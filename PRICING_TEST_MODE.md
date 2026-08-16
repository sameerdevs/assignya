# Pricing test mode — original values and how to revert

**Status:** test pricing is CURRENTLY ACTIVE in code.
**Set:** 2026-08-16
**Revert before:** taking the site public / removing `PRE_LAUNCH_GATE_PASSWORD`.

This file is the source of truth for restoring real pricing. Everything
needed to get back to normal is below — nothing is held anywhere else.

---

## ⚠️ Read this before testing in Stripe live mode

**Stripe's minimum charge is $0.50 USD.** A 1-cent price is rejected outright
(`Amount must be at least $0.50 usd`), which is why test pricing is 50¢ and
not 1¢. There is no way around this for card payments.

**A subscription keeps the price it was created at, forever.** If a real
person subscribes while Starter costs 50¢, they pay 50¢/month for the life of
that subscription. Reverting the price below does **not** change subscriptions
that already exist — you would have to migrate or cancel them by hand in
Stripe.

Therefore: only run live-mode price testing while the pre-launch gate is
still on (`PRE_LAUNCH_GATE_PASSWORD` set on Render, `VITE_SITE_LOCK_PASSWORD`
on Vercel), so no member of the public can reach checkout. Revert before the
gate comes off.

---

## Original values — restore these exactly

### `backend/src/config/plans.js`

| Plan | `price` | `priceLabel` | `extraWordPrice` | `wordLimit` |
| --- | --- | --- | --- | --- |
| free | `0` | `"$0/mo"` | `null` | `100` |
| starter | `20` | `"$20/mo"` | `1.0` | `20000` |
| pro | `35` | `"$35/mo"` | `0.9` | `50000` |
| max | `80` | `"$80/mo"` | `0.5` | `200000` |

`wordLimit` is **not** changed by test mode — listed only so you can confirm
nothing else drifted.

### `frontend/src/data/plans.js` (display only)

| Plan | `priceLabel` | `extraWordsLabel` |
| --- | --- | --- |
| free | `"$0"` | `"—"` |
| starter | `"$20"` | `"$1.00 / 1,000"` |
| pro | `"$35"` | `"$0.90 / 1,000"` |
| max | `"$80"` | `"$0.50 / 1,000"` |

### Stripe Price IDs (Render env vars)

Record your **original live-mode** Price IDs here before switching, because
nothing else in the repo stores them — they exist only in Render's
environment and in the Stripe dashboard:

```
STRIPE_PRICE_STARTER = ____________________  (original, $20/mo)
STRIPE_PRICE_PRO     = ____________________  (original, $35/mo)
STRIPE_PRICE_MAX     = ____________________  (original, $80/mo)
```

> Fill these in from Render → draft-assistant-api → Environment **before**
> you change them. This is the one piece of state that is not recoverable
> from source control.

---

## What test mode changes

Two independent things set prices, and both must be changed for a test to be
meaningful:

1. **Subscription prices** live in **Stripe**, not in this repo. `plans.js`
   `price`/`priceLabel` are only *display*. The amount actually charged for a
   subscription comes from the Stripe Price object named by
   `STRIPE_PRICE_STARTER` / `_PRO` / `_MAX`.

   Stripe Prices are **immutable** — you cannot edit an amount. You create a
   new Price and point the env var at it.

2. **Extra-word purchases** are computed in code, from `extraWordPrice`, in
   `routes/account.js` (`unit_amount: Math.round(cost * 100)`). Changing
   `extraWordPrice` changes the real charge immediately, no Stripe change
   needed.

So: changing `plans.js` alone tests the extra-words flow but leaves
subscriptions charging full price.

---

## Recommended test sequence

Most of what you want to prove does not need real money.

**Phase 1 — Stripe test mode (proves the whole workflow, no real charges).**
Swap `STRIPE_SECRET_KEY` to `sk_test_...` and `STRIPE_WEBHOOK_SECRET` to the
test endpoint's secret on Render, then run:

```bash
cd backend && node scripts/createStripeProducts.js
```

That script deliberately refuses to run against an `sk_live_` key. Paste the
printed Price IDs into Render. Use card `4242 4242 4242 4242`, any future
expiry, any CVC.

This exercises checkout → webhook → `applySubscriptionToUser` → plan and
`word_limit` written to the user row → feature gates and word limits
enforced. Identical code path to live.

**Phase 2 — one live 50¢ charge (proves money actually moves).**
The only thing test mode cannot prove is that real funds land in your bank.
For that, create **one** 50¢ Price in the Stripe dashboard (live mode),
point one env var at it, buy it once with a real card, confirm it appears in
your Stripe balance, then revert.

Do not leave live prices at 50¢ any longer than that single transaction.

---

## Revert checklist

- [ ] Restore the four rows in `backend/src/config/plans.js` from the table above
- [ ] Restore the four rows in `frontend/src/data/plans.js` from the table above
- [ ] Restore `STRIPE_PRICE_STARTER` / `_PRO` / `_MAX` on Render to the original IDs recorded above
- [ ] Restore `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to live values if you switched to test mode
- [ ] Redeploy Render, redeploy Vercel
- [ ] Check the public pricing page shows $20 / $35 / $80
- [ ] In Stripe, check **no subscription is sitting on a 50¢ price** — search
      Subscriptions by price. Any that exist must be cancelled or migrated by
      hand; reverting the price does not touch them.
- [ ] Archive the 50¢ Prices in Stripe so they can never be selected again
- [ ] Delete this file, or mark the status at the top as REVERTED

---

## Unrelated inconsistency spotted while doing this

Before this change, `frontend/src/data/plans.js` advertised the Free tier as
`wordsLabel: "100"` while `backend/src/config/plans.js` also had
`wordLimit: 100` — these agree. But the backend's `wordLimitLabel` for Free
reads `"100 words"` while the plan comparison table elsewhere has described it
as a "2-page preview" (~1000 words) historically. Worth confirming which
number you actually intend to sell, independently of this test.
