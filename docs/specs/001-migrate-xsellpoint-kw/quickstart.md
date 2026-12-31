# Validation guide

## Existing local preview only

From the repository root with Node 24, installed store dependencies and an existing local preview database and snapshot:

```sh
npm --prefix store test
npm --prefix store start
```

In another terminal:

```sh
curl -fsS http://127.0.0.1:3000/health
node store/verify.js
```

Expect healthy status and matching snapshot IDs, primary URLs and prices. For a fresh isolated preview see the [store guide](../../../store/README.md). Never run preview initialization on the Dokploy database. The old verifier assumes one variant per listing and WordPress URLs; it is **not** release evidence for the new store.

## Required staging tests after implementation

| Scenario | Exercise | Pass evidence |
| --- | --- | --- |
| S1 | Restore private backup, run dry comparison, interrupt after a parent and after a media upload, resume, rerun unchanged, then modify a test record. | Table and ID manifest, zero duplicate or lost rows, one update, no external side effects. |
| S2 | Compare every SKU, child, category, stock policy, image position and price with the final snapshot. Test sold-out, overlapping sale, duplicate SKU and missing photo. | Exact source match or resolved exception; failed imports cannot go live. |
| S3 | Use two synthetic customers, a guest and an unauthorized staff account. Attempt cross-account and cross-channel history access. | Only verified owner or authorized staff can read the specified records. |
| S4 | Compare statuses, item counts, gross and refunds separately. Replay import while observing a test mail sink, inventory and shipping queue. | All totals match to one fils exactly; zero new sends, stock movements and payments; one owner per outstanding order. |
| S5 | Preview campaign changes, deny publishing to editor-only role, publish as authorized merchant and roll back. | Correct mobile and desktop assets in both directions within five minutes. |
| S6 | Test 0.001, 12.345 and 32.000 KD, invalid precision, +965 formats, invalid area, and threshold ±1 fils. | Exact totals on cart, payment and receipt; invalid combinations rejected. |
| S7 | Sandbox success, duplicate, wrong merchant, wrong amount, cancellation, timeout, late success, partial/full refund. | Only verified matched payment settles once. No double refund. |
| S8 | Test all legacy paths, mobile widths 320/390/768 and desktop 1440, keyboard and reduced motion. Block old media host. | No broken referenced asset, redirect chain or layout overflow. Record performance and accessibility results. |

Archive redacted results by snapshot and release ID. Rehearse routing rollback both before and after a synthetic order. Stop on any unassigned active order, missing private restore proof, unverified media isolation or unreconciled financial amount.
