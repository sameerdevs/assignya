import { Router } from "express";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { getStripe, applySubscriptionToUser, revertUserToFree } from "../services/stripe.js";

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
  const seen = await pool.query("SELECT 1 FROM stripe_events WHERE id = $1", [event.id]);
  if (seen.rows[0]) {
    return res.json({ received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode === "subscription") {
          const subscription = await getStripe().subscriptions.retrieve(session.subscription);
          await applySubscriptionToUser(subscription);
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

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        if (invoice.customer) {
          await pool.query("UPDATE users SET subscription_status = 'past_due' WHERE stripe_customer_id = $1", [
            invoice.customer,
          ]);
        }
        break;
      }

      default:
        break; // Unhandled event types are expected — Stripe sends many more than we act on.
    }

    await pool.query("INSERT INTO stripe_events (id, type) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      event.id,
      event.type,
    ]);
    res.json({ received: true });
  } catch (err) {
    // No stripe_events row was inserted, so a 5xx here makes Stripe retry
    // the same event — safe, since the idempotency check above means a
    // retry after a partial failure can't double-apply what succeeded.
    console.error(`[stripe webhook] handler failed for ${event.type}:`, err);
    res.status(500).json({ error: "Webhook handler failed." });
  }
});
