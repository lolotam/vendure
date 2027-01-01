# Implementation plan · XsellPoint Kuwait

**Branch:** `xsellpoint-kuwait` · **Status:** Phase 1 started; staging and release pending. [Specification](spec.md) · [Baseline and sources](research.md) · [Model](data-model.md) · [Contracts](contracts/interfaces.md) · [Validation](quickstart.md)

**Release rule:** build on the destination host beside the live store. Keep the source host authoritative and read-only to migration tooling. A working application container is not proof of a successful migration. Do not cut traffic until the merchant accepts the reconciliation and rollback rehearsal.

## Technical context and constitution check

Node 24 and Vendure 3.9.0 run from `store/` with their own npm lockfile. `storefront/` is
served by the application. Test using Node's built-in runner and isolated database fixtures.
Run the project-local Spec Kit Bash scripts; [tasks](tasks.md) track progress and dependencies.

Design review against [constitution v1](../../../.specify/memory/constitution.md): I and II
require one writer and restore proof (phases 2, 4 and 7); III requires fils and sandbox tests
(phases 3, 5 and 6); IV requires schema and media isolation (phases 1 and 3); V requires
evidence before cutover (phase 7). No exceptions. These are design checks, not launch evidence.

## 1. Connect the two Dokploy services — platform engineer

1. Verify the private deployment inventory against the selected project, application, database and network membership. Read the failed build log with secrets redacted. Record rollback configuration, image digest, storage mounts and a tested backup. Stop if target identity or existing business data differs from [preflight](research.md).
2. In the existing MySQL service create `xsellpoint_vendure` (utf8mb4). Use distinct runtime and migration users, scoped to this schema. Keep the system database untouched. Ensure the configured bootstrap user has no unintended system privileges before launch. Use Dokploy secrets, not repository files. Verify runtime denial to other schemas. Keep port 3306 private.
3. Add a validated `DB_TYPE=mysql` configuration and pinned `mysql2` driver to `store/package.json` and lockfile. Use the private service DNS name for `DB_HOST`, port 3306 and explicit database, username and password. Fail closed on missing settings or reserved schema names. Keep SQLite preview and explicit PostgreSQL mode separate. Replace deployment-time synchronization with reviewed migrations; split Kuwait seed from schema creation. Confirm MySQL 8.4 compatibility, indexed string lengths, Arabic and three-decimal pricing.
4. Build `store/Dockerfile` with repo root context from a reviewed release containing these changes. Current GitHub master does not include them. Use a private Dokploy release upload or an explicitly approved Git revision. Do not silently commit, push or switch tracked branches. Configure persistent assets, private admin route and port 3000. Use the same image for API and worker, with supervised processes under the application service or an approved separate worker. Run migrations once before startup and scheduler once. Disable mail, live payments, fulfillment and indexing by search engines in rehearsal.
5. **Exit:** private `/health` succeeds, a Shop API query returns the KWD channel, a test record survives restart, one test job completes exactly once and the previous image can be restored. Keep the preview behind authentication; no public domain yet.

## 2. Capture and restore the whole source — database operator

1. Inventory source tables, views, triggers, routines, events, encodings, plugin versions, HPOS mode, URL settings and effective timezone. Obtain a dated consistent transaction snapshot with no source DDL during capture. Record the snapshot watermark and a separate uploads manifest. Export data and definitions without server grants or system databases. Keep original definitions in the encrypted archive; do not activate jobs, triggers or integrations during inspection.
2. Transfer directly over an authenticated encrypted channel into private the destination host storage, outside web roots and build contexts. Verify checksums and test decryption. Keep raw SQL and private media away from public buckets, logs, git and assistant output. Retain according to the merchant's backup policy.
3. Restore into an isolated, network-restricted scratch MySQL instance with no production privileges or outbound integrations. Check source/target engine differences, definers, collations, row counts per table, serialized values, totals and representative Arabic strings. Record each table's disposition. **Do not run the WordPress dump against the application schema.**
4. **Exit:** reproducible restore, verified archive, every table accounted for and a redacted report. Catalog, order and media work can now run independently against the copy.

## 3. Migrate products and media — commerce and storage engineers

- **3A · Catalog.** Replace the insert-only path in `store/catalog.js` for deployment. Load brands, collections, category hierarchy, attributes, translations and options before products. Diff source and preview IDs. Import simple products and individual child variations, sale schedules, precise prices, coupons, visibility, backorders and stock by location. Resolve SKU collisions by ID, never by merging. Remove preview-only parent variants only in fresh staging. Rebuild Vendure search. Compare prices against raw values, not rounded public API display.
- **3B · Images.** Provision a dedicated `xsellpoint` bucket on approved the destination host object storage. Only grant bucket-scoped access to Openinary and the importer. Confirm connected bucket routing with one logo: upload, read, transform, confirm checksum of the original and permissions. If unsupported, stop and decide on an isolated Openinary instance; do not fall back to another tenant's bucket. Inventory all uploads and external hero references. Preserve private originals separately. Upload validated storefront files in resumable batches, deduplicate identical content, then link gallery positions and variants after both tracks finish. Keep old paths for redirects. Recheck all media with WordPress access disabled in staging.
- **Exit:** one disposition per source ID and file; zero unaccounted errors, broken published images, pricing mismatches or duplicate children on rerun. No published page loads media from the old host.

## 4. Customers and transactions — commerce engineer with operations

Classify users by role and purchase history. Migrate permitted customer profiles, addresses and preferences with consent provenance. Keep guests unlinked unless ownership is verified. Require account activation; no reuse of WordPress passwords. Import historical orders from HPOS, order items, metadata, taxes, shipping, coupons and refund links into a read-only history model. Preserve immutable descriptions and totals when a product is gone. Expose history through authenticated customer and staff views. Map supported active operations separately; assign one fulfillment owner per open order and document any stock already deducted. No replay of workflows. Reconcile amounts by currency, status and refund parent. Test negative ownership checks and duplicate handling.

## 5. Recreate the Kuwait storefront — design and frontend

1. Capture actual desktop/mobile layouts, settings, menus, hero options, footer policies, logos, favicon, banners and original destinations. Document missing assets. First reproduce existing content; new GPT 2.6 Sunburset work requires the exact provider/model and approved brief. Never send private customer data or credentials to an image provider.
2. Replace fixed content in `storefront/index.html`, `shop.js`, `style.css` with editable, versioned sections. Build a restricted editor with draft preview, publish, schedule and rollback. Validate links, contrast and mobile crops. Render approved remote content as text or sanitized markup. Preserve accessible navigation, search, product URLs, galleries and old slugs.
3. Apply the CureMed patterns cited in [research](research.md): bilingual regions, +965 phone validation and integer fils. Add variant selection, cart, guest/account checkout, address validation and server-side shipping estimates. Reproduce actual flat-rate/free-shipping thresholds, discounts and tax settings from the source; test below, at and above each threshold. Review both languages at phone, tablet and desktop widths.
4. **Exit:** merchant completes S5 and testers pass S2, S6 and S8. No sample graphics or fake testimonials represented as original content.

## 6. Bookeey — payments engineer

Compare existing plugin behavior with official merchant documentation. Configure sandbox-only credentials and hosted checkout. Implement the [payment contract](contracts/interfaces.md), including server verification, replay handling, reconciliation and refund auditing. Exercise success, failure, cancellation, delayed confirmation, duplicate callbacks, timeouts, amount mismatch and refund. Reconcile with sandbox statements. Keep live methods disabled until merchant acceptance.

## 7. Rehearsal, cutover and recovery — release owner

- Run [acceptance tests](quickstart.md) twice on clean staging, then resume an interrupted run. Record timings, archive identity, release digest, outstanding exceptions and named owners. Perform a rollback rehearsal. Confirm backup retention, support contacts, monitoring, TLS, redirects and restricted admin access.
- Obtain explicit cutover approval and a maintenance window. Pause source checkout and edits through the owner; drain pending callbacks. Take a final consistent copy and media delta. Reconcile changed and deleted records including metadata-only edits, pending payments and stock. Keep one writer. Abort on any unknown payment, missing active order, unexplained difference or failed smoke test.
- Route traffic only after sign-off. Verify product, cart, delivery, order confirmation and callback routing. Remove staging indexing restrictions only from production. Monitor errors, conversion, payment reconciliation and broken images at launch, one hour and 24 hours.
- **Rollback:** before any new writes, revert routing and reopen the unchanged source. After new writes, pause checkout, preserve new orders and callback evidence, reconcile each new transaction and reservation with operations, then revert only when no order can be lost or charged twice. Do not simply restore yesterday's database. Retain the old store privately until merchant release.

## Governance and dependencies

Follow root and `docs/AGENTS.md`; keep hand-written store code separate from Vendure's generated reference. The local constitution and Bash templates govern this feature. This plan does not authorize public launch. Application build access, verified isolated storage, sandbox credentials, approved asset generation method and cutover sign-off are dependencies, not assumed successes.
