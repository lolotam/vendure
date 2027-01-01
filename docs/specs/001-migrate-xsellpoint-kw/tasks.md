# Tasks: XsellPoint Kuwait

US1–US8 correspond to S1–S8 in [spec.md](spec.md). Paths start at the repository root. Tests precede implementation; use synthetic fixtures only. For each new table test cross-channel denial and for each lookup verify shape and EXPLAIN against representative staging data. MySQL uses schema grants and application ownership checks, not PostgreSQL RLS.

## Phase 1 — Setup and database boundary

- [X] T001 Verify the project skills, templates and active feature using `.specify/scripts/bash/check-prerequisites.sh` and document routing in `AGENT.md`.
- [X] T002 Write failing unit tests for driver choice, missing or ambiguous settings, reserved databases and remote synchronization in `store/database.test.js`.
- [X] T003 Implement explicit MySQL, PostgreSQL and local SQLite settings in `store/database.js` and `store/index.js`; pin mysql2 in `store/package.json` and `store/package-lock.json`.
- [X] T004 Update `compose.store.yml`, `store/.env.example` and `store/README.md` for explicit database types and separate fresh bootstrap from runtime.
- [X] T005 Add isolated pull request checks in `.github/workflows/xsellpoint.yml` for store tests, storefront syntax and container build.
- [X] T006 (Verified on disposable MySQL 8.4.9 and SQLite with `XSP_TEST_MYSQL_PORT` set as in CI; private deployment is T007.) Add clean MySQL bootstrap, restart, job and schema isolation tests in `store/test/staging.test.js`, then reviewed migrations in `store/migrations/` and an independent Kuwait seed in `store/seed.js`.
- [ ] T007 Verify private deployment, scoped database grants, worker, scheduler and rollback using `store/Dockerfile` and record redacted results in `store/README.md`.

## Phase 2 — Source recovery and US1 (P0)

**Goal:** recover and replay one snapshot. **Test:** restore into isolation, interrupt, resume and diff.

- [ ] T008 [P] [US1] Test checksum failure and restore counts in `store/test/restore.test.js`.
- [ ] T009 [P] [US1] Test conflict, dry run and rerun behavior in `store/test/source-map.test.js`.
- [ ] T010 [US1] Implement encrypted consistent capture and isolated restore checks in `store/migration/snapshot.sh`; record dispositions for every table.
- [ ] T011 [US1] Implement run checkpoints and source maps in `store/migration/runs.js` with “Equal digest skips” and “resumed on same digest only”. Verify repeated imports and redacted reports.

## Phase 3 — US2 catalog and imagery (P0)

**Goal:** reproduce the saleable catalog. **Test:** compare each child, stock policy, price and gallery slot with the restored source.

- [ ] T012 [P] [US2] Test decimal-string conversion, duplicate SKUs, schedules, child options, terms, translations and inventory in `store/test/catalog-import.test.js`.
- [ ] T013 [P] [US2] Test missing media, unsafe formats, wrong bucket, partial responses and timeout retries in `store/test/media.test.js`.
- [ ] T014 [US2] Extend `store/catalog.js` for restored data and search indexing: “One variation per source child” and “Distinguish zero, missing and unlimited stock.”
- [ ] T015 [US2] Create isolated storage and implement scoped Openinary ingestion, immutable keys, deduplication and ordered gallery links in `store/migration/media.js`.
- [ ] T016 [US2] Replace preview assumptions in `store/verify.js` with complete ID, variation, amount and media reconciliation without WordPress access.

## Phase 4 — US3 customer access and US4 transaction handoff (P0)

**US3 test:** recover one synthetic account without exposing another's history. **US4 test:** assign every outstanding order once without sending any event.

- [ ] T017 [P] [US3] Test account activation, guest separation, consent and denied history reads in `store/test/customers.test.js`.
- [ ] T018 [P] [US4] Test status totals, refund parents and suppressed side effects in `store/test/history.test.js`.
- [ ] T019 [US3] Implement permitted profile and address import in `store/migration/customers.js` without credentials or administrator roles.
- [ ] T020 [US4] Import HPOS orders, lines, taxes, charges and refunds in `store/migration/history.js`; enforce “One owner at a time” for handoffs.
- [ ] T021 [US3] Add authorized paginated order views in `store/history.js` and `storefront/history.js`; prove owner and staff isolation.

## Phase 5 — US5 branding and US6 Kuwait checkout (P1)

**US5 test:** publish then revert bilingual content in five minutes. **US6 test:** complete both language flows with accurate fees and no invalid area.

- [ ] T022 [P] [US5] Test role denial, revision conflicts, scheduling and preview rollback in `store/test/branding.test.js`.
- [ ] T023 [P] [US6] Test +965 phone, governorate/area, coupon rules and thresholds ±1 fils in `store/test/checkout.test.js`.
- [ ] T024 [US5] Add editable sections, localized content, media ownership and publication audit in `store/branding.js` and `store/dashboard/`.
- [ ] T025 [US5] Recreate header, original logo, responsive slides, collections and policies in `storefront/index.html`, `storefront/shop.js` and `storefront/style.css`; check RTL and keyboard navigation.
- [ ] T026 [US6] Implement variant cart, addresses, bilingual delivery choices and authoritative server requote in `storefront/checkout.js` and `store/checkout.js`.

## Phase 6 — US7 Bookeey (P1)

**Test:** verify a matched sandbox payment settles once despite delayed or duplicate notification.

- [ ] T027 [P] [US7] Add sandbox response, mismatched amount, cancellation, timeout, refund and duplicate fixtures to `store/test/bookeey.test.js`.
- [ ] T028 [US7] Implement hosted payment, reconciliation and verified callback in `store/payments/bookeey.js` with “Unique verified provider transaction per merchant”.
- [ ] T029 [US7] Implement pending and return views in `storefront/payment.js`; compare receipts against sandbox statements and prove browser return cannot settle.

## Phase 7 — US8 continuity and release (P1)

**Test:** follow every legacy route without the old media host and rehearse rollback with an accepted order.

- [ ] T030 [P] [US8] Test redirects, retired links, media independence and performance budgets in `store/test/routes.test.js`.
- [ ] T031 [US8] Implement localized canonical mapping in `store/routes.js`; “Reject loops and external redirects.”
- [ ] T032 Rehearse restore, delta sync, browser acceptance and rollback using `docs/specs/001-migrate-xsellpoint-kw/quickstart.md`; retain redacted evidence privately.
- [ ] T033 Obtain merchant approval, execute the final freeze and routing checklist in `docs/specs/001-migrate-xsellpoint-kw/plan.md`, then reconcile new orders and monitor through 24 hours.

## Dependencies and implementation strategy

First PR: T001–T005, not a deployment. Private MVP: T006–T011. Phase 1 gates remote writes; US1 gates imports. US2 and US3 fixtures can proceed independently after US1; US4 uses the customer map and US3 history views need US4. US5 and US6 have separate editorial and pricing tests; US6 requires US2 for integration. US7 sandbox fixture work can parallel US6 UI; integration requires US6. US8 route tests can parallel US7 after US5. T032 requires all stories. T033 requires T032 and explicit release approval. A merged PR never counts as cutover.
