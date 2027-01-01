# Migration data model

Proposed additions alongside Vendure's managed tables, not replacement definitions. Scope every mapping to the Kuwait channel. Use foreign keys and unique composite keys for channel-owned records; validate Vendure channel membership before resolving any native entity. MySQL does not provide PostgreSQL row-level security: enforce isolation through separate schema grants, channel-aware services and negative authorization tests.

| Record | Identity, links and invariant |
| --- | --- |
| MigrationRun | Run ID, snapshot digest, cutoff, stage, attempt, checkpoint, counts, exception reasons. Planned → importing → reconciled → accepted; interrupted → resumed on same digest only. |
| SourceMap | Unique `(channel, source, kind, sourceId, locale)` with non-null locale sentinel, target ID, payload digest, last run and disposition. Equal digest skips; changed digest updates with conflict detection; absent records queued for review. |
| Catalog | Product → options → variants → SKU, price, stock policy and media. One variation per source child. Simple products have one variant. Map each term by taxonomy plus term ID. Distinguish zero, missing and unlimited stock. |
| MediaObject / MediaLink | Unique channel and digest; immutable bucket key, MIME, size, hash, visibility and verification state. Ordered links by owner, role, position and locale retain alt text and source path. Never expose private keys in published links. |
| Customer / HistoryOrder | Verified customer mapping or guest; unique channel and HPOS order ID, immutable currency, original line and address snapshots, shipping, tax, discounts, totals, status and timestamps. Index customer plus date. Refunds have distinct IDs and a parent order. Never infer net revenue from status alone. |
| FulfillmentHandoff | Unique channel and order, owner, stock deduction evidence, remaining action and handoff time. One owner at a time. |
| BrandRevision | Channel, locale, revision, ordered sections, media links, schedule, editor and publication state. Draft → preview → published → superseded. Rollback republishes an audited prior revision. |
| PaymentAttempt | Unique channel and attempt ID, order ID, expected integer fils, currency, provider reference, last verified state and time. Unique verified provider transaction per merchant. Pending → verified paid / failed / cancelled; uncertain → reconcile. Refunds are separate operations. |
| LegacyRoute | Unique channel and old locale/path → canonical destination or documented retired status. Reject loops and external redirects. |

Parse source monetary strings without float arithmetic. Preserve original precision in restricted history. Flag values requiring rounding rather than silently truncating. Store and compare dates in UTC with source offset evidence. Commit entity writes and checkpoints atomically; use recovery verification for separately stored media. Run query plans on staging for source lookups, order history and route resolution before bulk import.
