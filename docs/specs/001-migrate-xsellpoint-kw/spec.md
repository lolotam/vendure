# XsellPoint Kuwait store replacement

**001 · 2026-12-31 · Proposed** | [Implementation plan](plan.md) · [Evidence](research.md) · [Acceptance checklist](checklists/requirements.md)

## Outcome and boundaries

Replace the perfume store at xsellpoint.com without losing products, imagery, customer history, outstanding orders or existing links. The merchant must be able to change branding and merchandising without a developer. Shoppers must be able to browse and buy in Arabic or English, with the same prices and delivery terms as the current store.

First deliver a private, non-indexed rehearsal. WordPress remains the only live checkout and fulfillment authority until a separate go-live approval. The migration includes a recoverable copy of the complete source database, not a second publicly accessible WordPress installation. Preserve unsupported plugin records privately; never turn them into active features by accident. Exclude new pricing policy, cross-border expansion, ad campaigns and automatic customer outreach.

## User Scenarios & Testing

| ID | Priority and actor | Given / when / then |
| --- | --- | --- |
| S1 | P0 · Operator | Given a dated source copy, interrupt and resume the import, then run it again. Each source record has one disposition and an unchanged rerun creates no duplicates or side effects. |
| S2 | P0 · Shopper | Find a perfume by brand, name or category. Changing its size selects the correct photo, SKU, price and availability. A sold-out selection cannot be purchased. |
| S3 | P0 · Returning customer | After verified account recovery, see only personal order history and refunds. Guests stay guests. A different shopper cannot claim an order by entering an email address. |
| S4 | P0 · Operations | Review every outstanding order, its stock commitment and its single fulfillment owner. Importing it must not send email, charge, refund, decrement inventory or create a shipment. |
| S5 | P1 · Merchant | Replace logo, bilingual headline, mobile artwork, collection and link. Preview both directions, publish, and roll back to the prior revision without a code release. |
| S6 | P1 · Kuwait shopper | Switch languages without losing the basket. Enter a +965 number, governorate, area, block, street, building and optional floor, apartment and directions. Reject an area outside its governorate. Show delivery and the exact KD total before payment. |
| S7 | P1 · Paying customer | Complete a Bookeey sandbox payment; a repeat notification must not charge or fulfill twice. Cancellation, timeout or wrong amount never shows a paid confirmation. |
| S8 | P1 · Visitor | Follow a prior Arabic or English product/category link after rehearsal. Arrive directly or via one permanent redirect at its correct counterpart, including after the old media host is unavailable. |

## Requirements

### Functional Requirements

- **FR1 — Recoverability (S1).** Account for every table, including plugin tables. Prove restoration separately from normal store operations. Keep private records, access credentials and backups out of public media, source control and diagnostic output.
- **FR2 — Catalog (S1–2).** Preserve source IDs, relationships, slugs, localized text, sizes, attributes, brand, categories, fragrance notes where available, publication state, regular and special prices, sale windows, stock tracking, counts, backorders and coupon restrictions. Reconcile saleable variations separately. Never manufacture quantity from a stock indicator or treat a missing price as free.
- **FR3 — Media (S2, S5, S8).** Preserve all source originals privately. Publish only verified storefront assets in a dedicated XsellPoint bucket. Preserve gallery order, featured and variation images, alt text and brand associations. Distinguish files from references: shared images may appear in multiple galleries. Flag missing, unsafe or private files; never publish an entire uploads directory indiscriminately.
- **FR4 — History (S3–4).** Preserve customers, guest purchases, addresses, order lines, original prices, discounts, delivery, taxes, statuses, payment references, refunds, and approved reviews. Do not copy administrator rights, active sessions, payment secrets or passwords into customer accounts. Track unresolved matches for review.
- **FR5 — Design (S5, S8).** Recreate the current header, search, logo, Arabic hero slides, arrivals, brands, offers, international and Arabic fragrances, women/men collections, best sellers and footer. Let authorized staff edit text, artwork, colors, links, visibility, section order and schedules. Provide mobile crops, keyboard navigation, readable contrast and reduced motion. Prefer original artwork; use only the requested GPT 2.6 Sunburset for new generated marketing assets, after model identification and approval. No substitute generator or invented reviews.
- **FR6 — Kuwait (S6).** Default to Arabic right-to-left with English left-to-right. Preserve identity across translations. Use Kuwait time for new schedules; convert existing times using verified source offsets. One KD equals 1,000 fils. Use three decimal places, e.g. 12.345 KD. Match existing tax, delivery, coupon and stock rules against approved examples; do not copy pricing from another business.
- **FR7 — Payments (S7).** Enable only merchant-supported Bookeey methods. Verify final status, merchant, amount, order and currency independently of browser redirects. Support reconciliation and auditable refunds; no live transactions during rehearsal.
- **FR8 — Launch (S1, S4, S8).** Preserve search links, policy pages and redirects. Require a final change capture, restore rehearsal, operational sign-off and rollback plan before traffic changes.

### Edge Cases

The public catalog can lag behind the source. Never remove an item based on one absent public response. Handle repeated SKUs, deleted products on historical orders, orphan images, two addresses sharing a phone, refunded payments with separate refund records, unknown coupon rules, and price changes during checkout. Block ambiguous transactions rather than silently changing business terms. Existing merchant settings are authoritative, not the reference store. No access to other businesses' media or customer records is required.

## Success Criteria

1. Every source table is restored and reconciled; every object is mapped, archived with reason, or listed as an exception. No unexplained exceptions at launch.
2. All publishable products, variations and gallery positions match the final source, with zero fils difference in prices and historical totals by currency/status. No duplicate payments, refunds, notifications or fulfillment actions.
3. All referenced public images load without WordPress, and all approved legacy routes pass the link test. No private file is publicly retrievable through the storefront.
4. A merchant independently changes and restores a campaign within five minutes. A tester completes mobile checkout in each language without assistance. On representative mobile traffic, target 75th-percentile largest contentful paint ≤2.5 seconds and layout shift ≤0.1.
5. Every open order has an assigned owner before go-live. A rehearsed rollback preserves all accepted orders and payment outcomes.

## Key entities and slice design

Products own variations and ordered media; customers may own orders; orders retain historical line snapshots, payment attempts and linked refunds. Campaigns reference collections and approved media. See [data model](data-model.md), [contracts and permissions](contracts/interfaces.md) and [validation](quickstart.md) for the technical design. Live execution is gated by the evidence in the plan.

## Assumptions

The existing store remains the source of truth during rehearsal. The first deliverable is a
reviewable private database integration, not live ordering. Confirm fee rules, image-generation
availability and gateway methods against merchant evidence before enabling those features.
See [tasks](tasks.md) for the delivery sequence. Each US number matches the S number above.
