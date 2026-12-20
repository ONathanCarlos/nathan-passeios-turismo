# Standalone ADM departure editor (review / isolation only)

The user can set genuine date/time balances later. This change does not add
a guessed date, opening time, capacity number, price, or initial slot to any
table. The public release and legacy WhatsApp flow do not change.

## Independent controls

- The editor in ADM → Reservas uses **VITE_ONIX_DEPARTURE_ADMIN=1**. The
  authenticated Edge `admin-data` editor actions use
  **ONIX_DEPARTURE_ADMIN_ENABLE=1**. Both default off. The server verifies the
  existing private ADM session before making a database query; the browser
  never receives a service key. The editor refuses to open a writable form
  if the isolated table cannot be read.
- The flags for staged checkout, provider creation, shared/manual inventory
  and alerts stay off for this setup. **ONIX_CHECKOUT_SLOTS_ENABLE** is still
  used by the existing shared-inventory logic and only permits the existing
  per-reservation lookup (read-only) in its own stage; it cannot turn on the
  new independent editor or write a slot. Do not use it to prepare the agenda.
- In the editor, use Búzios/Brasília local date and hour and the verified
  **remaining** slots, not the total boat capacity or previous daily cap.
  Zero closes a departure in this calendar. A concurrent update is surfaced
  as a revision conflict; reload the hour and confirm the actual balance
  before writing again. Lancha and canonical uncapped lunch are not listed
  as payable slots. Non-active CMS entries cannot be edited. This is not an
  automatic public schedule feed; no legacy reservation is automatically booked.

## Test without checkout data

From the repo root with a disposable dependency folder containing
`@electric-sql/pglite@0.3.15`, `esbuild@0.25.12`, `@supabase/supabase-js@2.105.4`:

```sh
ONIX_E2E_DEPS=/path/to/disposable/deps node docs/testing/onix-departure-admin-isolated.mjs
npm run test -- src/test/checkoutSlotsAdmin.test.tsx
```

The harness executes the actual admin handler with a private fixture token and
intercepts every request. It installs the standalone agenda migration with only the slot table and CAS
RPC definitions, no order tables, gateway, scheduler, guest data, e-mail or
push. The starting slot table is empty. Values inserted during the test are
synthetic and disappear when PGlite closes.

## Later setup in hosted isolation

Before reaching a real ADM: use a separate HTTPS staging frontend and backend.
Reconcile the current release branch with main; ensure admin-data retains all
existing actions, tables, status and auth checks. Do not run the full payment
migration just to expose the editor: the additive
`20261218224000_onix_departure_admin.sql` makes an empty private agenda with no
other tables changed. In a fresh isolated installation the subsequent
checkout migration reuses this same table without dropping or re-seeding it;
the combined fixture confirms the existing revision and remaining seats
are preserved. Older disposable copies that previously applied the draft
in one step must be recreated; never rerun on a non-empty live schema. Do not copy test slots to production. If schema
installation, auth or revision checks fail, leave flags off and legacy
behavior unchanged.

Then enable only the two agenda flags in staging, verify empty first state,
save/edit/close **one synthetic slot in isolation**, and test the existing
ADM manual confirmation and WhatsApp path. Do not enable payments, start a
charge, publish to the public site, modify real inventory or ask the user
to enter a real schedule in the fixture. This branch applies no migrations.
