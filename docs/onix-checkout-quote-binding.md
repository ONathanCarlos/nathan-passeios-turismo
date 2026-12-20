# Binding a checkout quote to the pre-reservation

This module is a pure, fail-closed integration boundary. It does not start
payments, change pricing/availability, or affect the WhatsApp pre-reservation.

Currently the private reservation/voucher DB records date, ordered tour keys,
adult and passenger count, and quoted amounts. It records neither child ages
nor the package identity or QR campaign. The terms migration stores ordered
tour keys and a payload hash of the basic reservation but not those fields.
Issuing voucher components checks the active package contents but leaves no
immutable package key for checkout. Do not manufacture facts by copying the
new checkout POST, calculating ages from a passenger count, finding a package
by matching components, or choosing a promotion from its price.

## Wiring when the persistence is available

- When the customer reviews the form for the first time, normalize the
  selected booked package/campaign, method and child ages on the server.
  Verify the active package identity with original terms, current CMS price
  rules and promotion eligibility. Store metadata once, linked to the
  reservation and issuance in the same trusted transaction (no nullable fields
  other than explicit package/QR nulls). Return conflicts on changed retries;
  require a new reviewed quote. Treat ages as declared, not identity proof.
  Do not place them in public voucher responses, URL, logs, or notifications.
- The checkout Edge Function can perform this check before selecting catalog
  rows or calling an order/hold operation. Read the snapshot by the already
  proof-verified reservation/issuance ID. In the existing terms query select
  `tour_keys,context` and filter on `context = 'reservation'`. A real
  baseline dinner exemption is only trusted for the canonical lunch product;
  new CMS forms must use explicit product pricing/compliance metadata.
- Invoke `bindCheckoutSelection` with `items`, `reservationDate:
  reservation.data_viagem`, `adults: reservation.passageiros`, `people:
  issued.total_pessoas`, `savedCoupon: reservation.cupom_aplicado`, `terms`,
  `stored: trustedSelection`, and `requested: input`. Use only returned
  package key, QR key, ages and method for lookup/calculation. Do not
  authorize the rounded browser price, which may only match the recomputed
  server total and original review amount. Retail CMS and coupon eligibility
  checks remain mandatory. Do not parse customer-authored WhatsApp text.
- The default rejects a missing or mismatched snapshot. Keep the shopper at
  the review step and leave the existing WhatsApp CTA available; do not debit
  availability. The optional legacy fallback is only for known sandbox
  fixtures of a plain, independently repriced adult-only single activity or
  canonical lunch, without coupon. It cannot bind omitted historical pricing
  choices; do not enable it in production or to enable live payment on old
  reservations. Existing gateway status/return reconciliation is unaffected.
- Smoke test two active packages with identical products but different keys,
  QR vs conventional, and ages 5/6/10/11. Simulate a second reviewer updating
  the quote after voucher issuance. Before real-use review, test these
  cases through real UI and the isolated DB with synthetic data.

The test fixture at the existing integrated harness needs an explicit
`context: 'reservation'` (or complete trusted metadata) when wiring.
No schema/auth migration or checkout endpoint changes are part of this commit.

## Sandbox-only SQL prototype

The insert-once table/function are in `docs/testing/onix-checkout-review-selection.sql`, intentionally **not** in automated migration directories. Run `ONIX_E2E_DEPS=/path/to/test/dependencies node docs/testing/onix-checkout-review-selection.mjs` against disposable PGlite only. It applies the real base voucher and terms SQL plus synthetic input. The write RPC locks the original proof-verified pending issuance, allows exact replay, rejects any changed facts, prohibits adding facts after a previously issued voucher, and does not change any old save/issue functions. Old frontend clients still save/send pre-reservations and issue official vouchers as before, with no checkout record.

The insert-only helper by itself is not an atomic replacement for first review/save. The separate sandbox draft `docs/testing/onix-checkout-atomic-review.sql` adds `onix_create_review_with_terms_v1` for forms with reservation terms (non-lunch). It writes a fresh reservation/challenge, calls the existing versioned terms writer, and stores the immutable selection in one database transaction. The terms fingerprint is recomputed from normalized reservation, terms, proof and selection, including package and campaign; a caller-supplied hash is discarded. The legacy terms advisory lock is reused, and the voucher request unique constraint prevents attaching newly declared facts to an old ordinary pre-reservation. Identical replays return the same ID with no new rows even after voucher issuance, while an invalid snapshot rolls back the reservation, challenge and terms. The PGlite test covers both behaviors and an unchanged legacy create+issue path.

Do not wire it to a browser-facing endpoint or place it in production migrations. A future internal service call must first validate the original booking terms, canonical quote/campaign and form payload like the existing Edge handlers and must retain the normalized inputs and both request keys on a lost response. Do not retry an ambiguous error through a separate legacy writer; retry the identical operation first. On a definite failure leave the regular WhatsApp path available without presenting online checkout. No lunch alias, production table/grant changes, activation, or new data collection are included. Before deployment, verify server-only configuration, independent CMS/promotion checks, existing role privileges on a separate environment, and prevent legacy quote fallback from being enabled in live code.
