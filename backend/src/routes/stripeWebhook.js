import { Router } from "express";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { getStripe, applySubscriptionToUser, revertUserToFree } from "../services/stripe.js";
import { handleReferralConversion } from "../services/referrals.js";

const REFERRAL_REWARD_CAP_PCT = 100;

export const stripeWebhookRouter = Router();

// Mounted in server.js with express.raw() and BEFORE the global
// express.json() — Stripe's signature verification needs the exact raw
// request body bytes, which express.json() would have already consumed
// and reserialized (breaking the signature check) if this ran after it.
stripeWebhookRouter.post("/", async (req, res) => {
  let event;
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      env.stripeWebhookSecret
    );
  } catch (err) {
    console.error("[stripe webhook] signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Stripe redelivers on anything but a 2xx, and can send the same event
  // more than once in the ordinary course of things — skip anything
  // already applied so a retry can't double-credit a word purchase or
  // reapply a stale subscription state over a newer one.
  //
  // Claiming the event with an INSERT is what makes this safe. The previous
  // version did SELECT-then-(much later)-INSERT, so two copies of the same
  // event delivered in parallel both saw "not seen yet" and both ran the
  // handler — crediting a words purchase twice. The primary key on
  // stripe_events.id means exactly one of them wins the insert here.
  const claim = await pool.query(
    "INSERT INTO stripe_events (id, type) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [event.id, event.type]
  );
  if (claim.rowCount === 0) {
    return res.json({ received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode === "subscription") {
          const subscription = await getStripe().subscriptions.retrieve(session.subscription);
          await applySubscriptionToUser(subscription);

          // A referred friend's first paid subscription is the conversion
          // event (see services/referrals.js) — resolve them by customer id
          // rather than session.metadata, since that's already the single
          // source of truth applySubscriptionToUser itself just wrote from.
          const refereeResult = await pool.query("SELECT id FROM users WHERE stripe_customer_id = $1", [
            subscription.customer,
          ]);
          const refereeUserId = refereeResult.rows[0]?.id;
          if (refereeUserId) {
            await handleReferralConversion(refereeUserId);
          }
        } else if (session.mode === "payment") {
          const userId = session.metadata?.userId;
          const quantity = Number(session.metadata?.quantity);
          if (userId && Number.isInteger(quantity) && quantity > 0) {
            await pool.query("UPDATE users SET extra_words_balance = extra_words_balance + $1 WHERE id = $2", [
              quantity,
              userId,
            ]);
          }
        }
        break;
      }

      case "customer.subscription.updated":
        await applySubscriptionToUser(event.data.object);
        break;

      case "customer.subscription.deleted":
        await revertUserToFree(event.data.object);
        break;

      // Draft renewal invoices only — fired before Stripe finalizes the
      // invoice (typically ~1 hour later), which is the only window a
      // discount can still be attached in. One-time "extra words" invoices
      // have no `subscription`, so they're untouched here.
      case "invoice.created": {
        const invoice = event.data.object;
        if (!invoice.subscription || invoice.status !== "draft" || !invoice.customer) break;

        const userResult = await pool.query(
          "SELECT id, paid_invoice_count, referral_discount_balance_pct FROM users WHERE stripe_customer_id = $1",
          [invoice.customer]
        );
        const user = userResult.rows[0];
        // paid_invoice_count >= 1 means this invoice is at least the user's
        // 2nd ever — the "second month" the referral reward targets.
        if (!user || user.paid_invoice_count < 1 || user.referral_discount_balance_pct <= 0) break;

        const pctApplied = Math.min(REFERRAL_REWARD_CAP_PCT, user.referral_discount_balance_pct);
        const stripe = getStripe();
        const coupon = await stripe.coupons.create({
          percent_off: pctApplied,
          duration: "once",
          name: "Referral reward",
          metadata: { userId: String(user.id), kind: "referral" },
        });
        await stripe.invoices.update(invoice.id, { discounts: [{ coupon: coupon.id }] });

        await pool.query(
          `INSERT INTO referral_invoice_applications (user_id, stripe_invoice_id, coupon_id, pct_applied)
           VALUES ($1, $2, $3, $4)`,
          [user.id, invoice.id, coupon.id, pctApplied]
        );
        break;
      }

      // No invoice.payment_succeeded/paid handling existed before this —
      // paid_invoice_count (the anti-farm counter) is written here, and the
      // referral discount balance is only ever spent once Stripe actually
      // collected payment, not merely when the coupon was attached above.
      case "invoice.paid": {
        const invoice = event.data.object;
        if (!invoice.subscription || !invoice.customer) break;

        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query(
            "UPDATE users SET paid_invoice_count = paid_invoice_count + 1 WHERE stripe_customer_id = $1",
            [invoice.customer]
          );
          const applicationResult = await client.query(
            "SELECT id, user_id, pct_applied FROM referral_invoice_applications WHERE stripe_invoice_id = $1 AND status = 'applied'",
            [invoice.id]
          );
          const application = applicationResult.rows[0];
          if (application) {
            await client.query(
              "UPDATE users SET referral_discount_balance_pct = referral_discount_balance_pct - $1 WHERE id = $2",
              [application.pct_applied, application.user_id]
            );
            await client.query("UPDATE referral_invoice_applications SET status = 'confirmed' WHERE id = $1", [
              application.id,
            ]);
          }
          await client.query("COMMIT");
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        } finally {
          client.release();
        }
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        if (invoice.customer) {
          await pool.query("UPDATE users SET subscription_status = 'past_due' WHERE stripe_customer_id = $1", [
            invoice.customer,
          ]);
        }
        // The balance was never decremented for a merely-"applied" ledger
        // row (that only happens in invoice.paid above), so there's nothing
        // to refund — just close the row out so it isn't left dangling.
        await pool.query(
          "UPDATE referral_invoice_applications SET status = 'reversed' WHERE stripe_invoice_id = $1 AND status = 'applied'",
          [invoice.id]
        );
        break;
      }

      default:
        break; // Unhandled event types are expected — Stripe sends many more than we act on.
    }

    res.json({ received: true });
  } catch (err) {
    // Release the claim so Stripe's retry of this event isn't rejected as a
    // duplicate and silently dropped. The 5xx below is what triggers that
    // retry.
    await pool
      .query("DELETE FROM stripe_events WHERE id = $1", [event.id])
      .catch((cleanupErr) =>
        console.error(`[stripe webhook] failed to release claim on ${event.id}:`, cleanupErr.message)
      );
    console.error(`[stripe webhook] handler failed for ${event.type}:`, err);
    res.status(500).json({ error: "Webhook handler failed." });
  }
});
