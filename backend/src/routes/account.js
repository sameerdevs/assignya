import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import path from "node:path";
import { pool } from "../db/pool.js";
import { requireAuth, requireVerifiedEmail } from "../middleware/auth.js";
import { extractStyleAttributes } from "../services/styleExtraction.js";
import { getWordUsage } from "../services/wordUsage.js";
import { getReferralSummary, ReferralIneligibleError } from "../services/referrals.js";
import { PLANS, getPlan } from "../config/plans.js";
import { env } from "../config/env.js";
import { getStripe, getOrCreateStripeCustomer, priceIdForPlan } from "../services/stripe.js";
import { styleExtractionLimiter } from "../middleware/rateLimit.js";
import { asString } from "../utils/validation.js";

export const accountRouter = Router();
accountRouter.use(requireAuth);

const OUTPUT_DIR = path.resolve("output");

// Mirrors routes/auth.js's issueToken — used after a password change, which
// invalidates the caller's current token along with everyone else's.
function issueToken(userId, tokenVersion = 0) {
  return jwt.sign({ sub: userId, tv: tokenVersion }, env.jwtSecret, {
    expiresIn: "7d",
    algorithm: "HS256",
  });
}

accountRouter.get("/me", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, academic_level, created_at,
              default_citation_style, default_output_format, allow_rehumanize_done,
              (email_verified_at IS NOT NULL) AS email_verified,
              (password_hash IS NOT NULL) AS has_password
       FROM users WHERE id = $1`,
      [req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Academic level directly shapes how drafts are written (vocabulary,
// argument depth, citation expectations), so it needs to stay editable
// here even though it's collected once at signup.
accountRouter.put("/me", async (req, res, next) => {
  try {
    const { name, academicLevel } = req.body;
    if (!name || !academicLevel) {
      return res.status(400).json({ error: "name and academicLevel are both required." });
    }
    const result = await pool.query(
      `UPDATE users SET name = $1, academic_level = $2
       WHERE id = $3
       RETURNING id, name, email, academic_level, created_at,
                 default_citation_style, default_output_format`,
      [name, academicLevel, req.userId]
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// New-project defaults — kept separate from PUT /me since these are
// preferences, not profile identity, and belong to a different section of
// the Account Settings page. Generate.jsx prefills its citation-style/
// output-format fields from these. citationStyle may be "" (meaning "Let
// AI determine", the same as the dropdown's default option) which is
// stored as NULL rather than the literal empty string.
const ALLOWED_DEFAULT_CITATION_STYLES = new Set(["", "APA", "MLA", "Chicago", "Harvard", "IEEE"]);
const ALLOWED_DEFAULT_OUTPUT_FORMATS = new Set(["docx", "pdf"]);

accountRouter.put("/preferences", async (req, res, next) => {
  try {
    const { defaultCitationStyle, defaultOutputFormat } = req.body;
    if (!ALLOWED_DEFAULT_CITATION_STYLES.has(defaultCitationStyle)) {
      return res.status(400).json({ error: "Invalid defaultCitationStyle." });
    }
    if (!ALLOWED_DEFAULT_OUTPUT_FORMATS.has(defaultOutputFormat)) {
      return res.status(400).json({ error: "Invalid defaultOutputFormat." });
    }

    const result = await pool.query(
      `UPDATE users
       SET default_citation_style = NULLIF($1, ''), default_output_format = $2
       WHERE id = $3
       RETURNING id, name, email, academic_level, created_at,
                 default_citation_style, default_output_format`,
      [defaultCitationStyle, defaultOutputFormat, req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Irreversible — password-confirmed rather than a bare button click, same
// bar as changing the password above. Cancels any active Stripe subscription
// and deletes the Stripe customer first (best-effort — a Stripe hiccup
// shouldn't block someone from deleting their own account), then deletes
// the user row, which cascades to style_profiles and generation_jobs
// (see db/migrations/001_init.sql's ON DELETE CASCADE).
accountRouter.delete("/me", async (req, res, next) => {
  try {
    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ error: "password is required to delete your account." });
    }

    const result = await pool.query(
      "SELECT password_hash, stripe_customer_id, stripe_subscription_id FROM users WHERE id = $1",
      [req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });

    const { password_hash, stripe_customer_id, stripe_subscription_id } = result.rows[0];
    // A Google-only account (migration 027) has no hash to compare against,
    // and bcrypt.compare throws on a null one. Rather than dropping the
    // confirmation bar for exactly the accounts that can't meet it, send
    // them through "set a password" first — deletion is irreversible and
    // cascades, so it should stay the hardest thing in here to do by
    // accident.
    if (!password_hash) {
      return res.status(400).json({
        error:
          "This account signs in with Google and has no password yet. Set a password in Account settings first, then delete.",
      });
    }
    const matches = await bcrypt.compare(password, password_hash);
    if (!matches) return res.status(401).json({ error: "Incorrect password." });

    if (stripe_subscription_id || stripe_customer_id) {
      try {
        const stripe = getStripe();
        if (stripe_subscription_id) await stripe.subscriptions.cancel(stripe_subscription_id);
        if (stripe_customer_id) await stripe.customers.del(stripe_customer_id);
      } catch (err) {
        console.error(`[account delete] Stripe cleanup failed for user ${req.userId}:`, err.message);
      }
    }

    // Collect the rendered files before the cascade removes the job rows
    // that name them — otherwise erasure leaves every exported document
    // sitting on disk after the account that owned it is gone.
    const jobsResult = await pool.query(
      "SELECT id, output_format FROM generation_jobs WHERE user_id = $1 AND output_file_url IS NOT NULL",
      [req.userId]
    );

    await pool.query("DELETE FROM users WHERE id = $1", [req.userId]);

    for (const job of jobsResult.rows) {
      for (const ext of ["docx", "pdf"]) {
        fs.promises.unlink(path.join(OUTPUT_DIR, `${job.id}.${ext}`)).catch((err) => {
          if (err.code !== "ENOENT") {
            console.warn(`[account delete] failed to remove ${job.id}.${ext}: ${err.message}`);
          }
        });
      }
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

accountRouter.put("/password", async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword) {
      return res.status(400).json({ error: "newPassword is required." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    const result = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.userId]);
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });

    // Doubles as "set an initial password" for a Google-only account, which
    // has no current password to prove (migration 027). Requiring one would
    // lock those users out of ever having a password, and there's no security
    // gained: requireAuth already proved they hold a valid session for this
    // account, which is the same thing currentPassword establishes.
    const existingHash = result.rows[0].password_hash;
    if (existingHash) {
      if (!currentPassword) {
        return res.status(400).json({ error: "currentPassword and newPassword are both required." });
      }
      const matches = await bcrypt.compare(currentPassword, existingHash);
      if (!matches) return res.status(401).json({ error: "Current password is incorrect." });
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    // Bumping token_version revokes every JWT issued before this moment
    // (see middleware/auth.js). Changing your password is usually an
    // attempt to cut off someone who has access; leaving their existing
    // 7-day token working would defeat it.
    await pool.query(
      "UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2",
      [newHash, req.userId]
    );
    // The caller's own token is now stale too — hand back a fresh one so
    // the user isn't logged out of the tab they just changed it in.
    const versionResult = await pool.query("SELECT token_version FROM users WHERE id = $1", [req.userId]);
    const token = issueToken(req.userId, versionResult.rows[0].token_version);
    res.json({ ok: true, token });
  } catch (err) {
    next(err);
  }
});

// Real usage stats (no billing system exists yet, so this reports actual
// activity rather than any fabricated plan/quota data), plus the word_limit
// quota (null until a package is assigned) so the dashboard can show usage
// against a real package once one exists.
accountRouter.get("/usage", async (req, res, next) => {
  try {
    const usage = await getWordUsage(req.userId);
    if (!usage) return res.status(404).json({ error: "User not found." });
    res.json({ usage });
  } catch (err) {
    next(err);
  }
});

accountRouter.get("/plans", (req, res) => {
  res.json({ plans: Object.values(PLANS) });
});

// Auto-creates the caller's referral code on first request (paid plans
// only — see getOrCreateReferralCode). 402 lets the frontend render an
// upsell state instead of a broken referral panel.
accountRouter.get("/referrals", async (req, res, next) => {
  try {
    const summary = await getReferralSummary(req.userId, env.appUrl);
    res.json(summary);
  } catch (err) {
    if (err instanceof ReferralIneligibleError) {
      return res.status(402).json({ error: err.message });
    }
    next(err);
  }
});

// Downgrading to Free is the one plan change that isn't a Stripe checkout —
// there's nothing to pay for, only a subscription to cancel (if any). The
// cancellation itself doesn't touch plan/word_limit here; it fires a
// customer.subscription.deleted webhook (see routes/stripeWebhook.js) which
// is the single place subscription state gets written onto the user row.
// Switching TO a paid tier goes through POST /account/checkout instead,
// since that may need a Checkout Session (no payment method on file yet)
// or a direct prorated subscription update (already subscribed) depending
// on current state.
accountRouter.put("/plan", async (req, res, next) => {
  try {
    const { planId } = req.body;
    if (planId !== "free") {
      return res.status(400).json({
        error: 'Only "free" can be set directly. Use POST /account/checkout to switch to a paid plan.',
      });
    }

    const result = await pool.query("SELECT stripe_subscription_id FROM users WHERE id = $1", [req.userId]);
    if (!result.rows[0]) return res.status(404).json({ error: "User not found." });

    const subscriptionId = result.rows[0].stripe_subscription_id;
    if (subscriptionId) {
      await getStripe().subscriptions.cancel(subscriptionId);
      // subscription.deleted webhook applies the free-plan revert; usage
      // below may briefly still reflect the old plan until it lands.
    } else {
      // No subscription ever existed (e.g. account never left Free) — just
      // apply directly since there's no webhook coming to do it for us.
      const free = getPlan("free");
      await pool.query("UPDATE users SET plan = $1, word_limit = $2 WHERE id = $3", [
        free.id,
        free.wordLimit,
        req.userId,
      ]);
    }

    const usage = await getWordUsage(req.userId);
    res.json({ usage });
  } catch (err) {
    next(err);
  }
});

// quantity must be a whole multiple of 1,000 so the price always divides
// cleanly; capped well above any realistic single purchase as a sanity
// backstop against a stray direct API call, not a real business limit.
const EXTRA_WORDS_MIN = 1000;
const EXTRA_WORDS_MAX = 500000;

// Kicks off a Stripe Checkout Session for either a plan upgrade/change or a
// one-time extra-words purchase. Nothing here writes plan/word_limit/
// extra_words_balance directly — that only happens once Stripe confirms
// payment, via the checkout.session.completed / customer.subscription.updated
// webhooks (see routes/stripeWebhook.js). This route only ever initiates.
// Both /account and /plans have a full plan-switching UI (see
// components/PlanUsagePanel.jsx), so Checkout should bounce back to
// whichever one the user actually started from — allowlisted rather than
// accepted as an arbitrary URL, since this becomes part of a redirect target.
const CHECKOUT_RETURN_PATHS = ["/account", "/plans"];

// Verification required before money changes hands. Not about abuse — it's
// that generation is gated on the same flag, so without this a student could
// pay for a plan and only then discover they can't generate anything with it.
// Taking payment for access we're about to refuse is the worse outcome. The
// billing portal below is deliberately NOT gated: existing subscribers were
// all backfilled as verified, and locking someone out of managing a
// subscription they already pay for would be its own bug.
accountRouter.post("/checkout", requireVerifiedEmail, async (req, res, next) => {
  try {
    const { type } = req.body;
    const returnTo = CHECKOUT_RETURN_PATHS.includes(req.body?.returnTo) ? req.body.returnTo : "/account";

    if (type === "plan") {
      const { planId } = req.body;
      if (!["starter", "pro", "max"].includes(planId)) {
        return res.status(400).json({ error: `"${planId}" isn't a paid plan.` });
      }
      const priceId = priceIdForPlan(planId);
      if (!priceId) {
        return res.status(500).json({ error: "This plan isn't configured for checkout yet." });
      }

      const userResult = await pool.query(
        "SELECT stripe_subscription_id, subscription_status FROM users WHERE id = $1",
        [req.userId]
      );
      if (!userResult.rows[0]) return res.status(404).json({ error: "User not found." });
      const { stripe_subscription_id: subscriptionId, subscription_status: status } = userResult.rows[0];

      const stripe = getStripe();

      // Already paying for a different tier — change it in place (Stripe
      // prorates immediately) rather than starting a second subscription.
      if (subscriptionId && (status === "active" || status === "trialing")) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        await stripe.subscriptions.update(subscriptionId, {
          items: [{ id: subscription.items.data[0].id, price: priceId }],
          proration_behavior: "create_prorations",
        });
        // customer.subscription.updated webhook applies the new plan to
        // the DB — respond immediately, frontend re-fetches usage shortly.
        return res.json({ pending: true, checkoutUrl: null });
      }

      const customerId = await getOrCreateStripeCustomer(req.userId);
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${env.appUrl}${returnTo}?checkout=success`,
        cancel_url: `${env.appUrl}${returnTo}?checkout=cancel`,
        metadata: { userId: String(req.userId), planId },
      });
      return res.json({ pending: false, checkoutUrl: session.url });
    }

    if (type === "words") {
      const quantity = Number(req.body?.quantity);
      if (!Number.isInteger(quantity) || quantity % 1000 !== 0 || quantity < EXTRA_WORDS_MIN || quantity > EXTRA_WORDS_MAX) {
        return res.status(400).json({
          error: `quantity must be a whole multiple of 1,000 between ${EXTRA_WORDS_MIN} and ${EXTRA_WORDS_MAX}.`,
        });
      }

      const planResult = await pool.query("SELECT plan FROM users WHERE id = $1", [req.userId]);
      if (!planResult.rows[0]) return res.status(404).json({ error: "User not found." });
      const plan = getPlan(planResult.rows[0].plan);
      if (plan.extraWordPrice == null) {
        return res.status(402).json({
          error: "Your current plan doesn't support buying extra words. Upgrade to Starter or above first.",
        });
      }

      const cost = Math.round((quantity / 1000) * plan.extraWordPrice * 100) / 100;
      const customerId = await getOrCreateStripeCustomer(req.userId);

      const session = await getStripe().checkout.sessions.create({
        mode: "payment",
        customer: customerId,
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: Math.round(cost * 100),
              product_data: { name: `${quantity.toLocaleString()} extra words` },
            },
            quantity: 1,
          },
        ],
        success_url: `${env.appUrl}${returnTo}?checkout=success`,
        cancel_url: `${env.appUrl}${returnTo}?checkout=cancel`,
        metadata: { userId: String(req.userId), quantity: String(quantity) },
      });
      return res.json({ checkoutUrl: session.url });
    }

    return res.status(400).json({ error: 'type must be "plan" or "words".' });
  } catch (err) {
    next(err);
  }
});

// Stripe-hosted billing management (update card, view invoices, cancel) —
// no need to build any of that ourselves.
accountRouter.post("/portal", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT stripe_customer_id FROM users WHERE id = $1", [req.userId]);
    if (!result.rows[0]?.stripe_customer_id) {
      return res.status(400).json({ error: "No billing account yet — subscribe to a paid plan first." });
    }
    const session = await getStripe().billingPortal.sessions.create({
      customer: result.rows[0].stripe_customer_id,
      return_url: `${env.appUrl}/account`,
    });
    res.json({ portalUrl: session.url });
  } catch (err) {
    next(err);
  }
});

// The style profile is always visible and editable — never a black box.
accountRouter.get("/style-profile", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, raw_paragraph, extracted_attributes, updated_at FROM style_profiles WHERE user_id = $1",
      [req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "No style profile found." });
    res.json({ styleProfile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Direct edit of the extracted attributes (e.g. user disagrees with the
// inferred vocabulary register or wants to add a connector word).
accountRouter.put("/style-profile", async (req, res, next) => {
  try {
    const { extractedAttributes } = req.body;
    if (!extractedAttributes || typeof extractedAttributes !== "object") {
      return res.status(400).json({ error: "extractedAttributes object is required." });
    }
    const result = await pool.query(
      `UPDATE style_profiles SET extracted_attributes = $1, updated_at = now()
       WHERE user_id = $2 RETURNING id, raw_paragraph, extracted_attributes, updated_at`,
      [JSON.stringify(extractedAttributes), req.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "No style profile found." });
    res.json({ styleProfile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// Re-run extraction from a new (or edited) raw paragraph.
// Reachable by every account and now part of onboarding (the post-signup
// writing-sample prompt calls it), so it's throttled — it's an LLM round
// trip, and rawParagraph goes straight into the prompt.
accountRouter.post("/style-profile/re-extract", styleExtractionLimiter, async (req, res, next) => {
  try {
    // Bounded at the same 2000 characters the signup form enforces. Without
    // a cap, this endpoint accepted an arbitrarily long paragraph and paid
    // to send all of it to the provider.
    const paragraph = asString(req.body.rawParagraph, { maxLength: 2000 });
    if (req.body.rawParagraph !== undefined && paragraph === null) {
      return res.status(400).json({
        error: "The writing sample must be text of 2000 characters or fewer.",
      });
    }

    let paragraphToUse = paragraph;
    if (!paragraphToUse) {
      const existing = await pool.query(
        "SELECT raw_paragraph FROM style_profiles WHERE user_id = $1",
        [req.userId]
      );
      paragraphToUse = existing.rows[0]?.raw_paragraph;
    }
    if (!paragraphToUse) {
      return res.status(400).json({ error: "No paragraph available to extract from." });
    }

    const extractedAttributes = await extractStyleAttributes(paragraphToUse);
    const result = await pool.query(
      `UPDATE style_profiles
       SET raw_paragraph = $1, extracted_attributes = $2, updated_at = now()
       WHERE user_id = $3
       RETURNING id, raw_paragraph, extracted_attributes, updated_at`,
      [paragraphToUse, JSON.stringify(extractedAttributes), req.userId]
    );
    res.json({ styleProfile: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// A plain JSON snapshot of everything the account owns — profile, style
// profile, and every project's metadata + draft text. Returned as a normal
// JSON response (not a file download with Content-Disposition) since the
// route requires the Bearer auth header a plain browser navigation can't
// send; the frontend fetches this and builds the downloadable file itself
// client-side (see downloadJson in api/client.js).
accountRouter.get("/export", async (req, res, next) => {
  try {
    const userResult = await pool.query(
      `SELECT id, name, email, academic_level, created_at, plan,
              default_citation_style, default_output_format
       FROM users WHERE id = $1`,
      [req.userId]
    );
    if (!userResult.rows[0]) return res.status(404).json({ error: "User not found." });

    const styleProfileResult = await pool.query(
      "SELECT raw_paragraph, extracted_attributes, updated_at FROM style_profiles WHERE user_id = $1",
      [req.userId]
    );

    const jobsResult = await pool.query(
      `SELECT id, title, subject, task_brief, output_format, status, draft_content,
              summary, created_at, completed_at
       FROM generation_jobs WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.userId]
    );

    res.json({
      exportedAt: new Date().toISOString(),
      account: userResult.rows[0],
      styleProfile: styleProfileResult.rows[0] || null,
      projects: jobsResult.rows,
    });
  } catch (err) {
    next(err);
  }
});
