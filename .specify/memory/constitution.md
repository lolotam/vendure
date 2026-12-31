<!-- Sync impact: unversioned → 1.0.0. Added principles I–V, deployment boundaries,
verification and governance. Removed: none. Deferred clauses: none. -->
# XsellPoint Kuwait Constitution

## Core Principles

### I. One live store

WordPress MUST remain the only live checkout and fulfillment authority until an approved
cutover. Rehearsals MUST isolate traffic and suppress real payments, mail and shipments.
Every open order MUST have exactly one fulfillment owner before switching traffic.

### II. Recoverable migration

The source MUST be read-only to migration jobs. Prove an isolated restore before transforming
records. Every source ID MUST have a recorded disposition. Repeating an unchanged import MUST
create no duplicate entities or side effects. An unexplained discrepancy blocks launch.

### III. Kuwait commerce integrity

Store and compare KWD as integer fils. Validate prices, stock, tax, shipping and coupons against
merchant evidence. Settle only a verified, matched provider transaction once. Browser returns
alone MUST NOT change payment state. Preserve Arabic RTL and English LTR checkout parity.

### IV. Private by default

Separate migration, runtime, media and editorial permissions. Secrets, archives, customer data
and payment records MUST stay out of public storage, source control and diagnostic output.
Only reviewed storefront assets may be published to the dedicated XsellPoint bucket.

### V. Evidence before release

Every completed task MUST identify a reproducible check or reviewed evidence. Local preview,
private staging and production are distinct outcomes. Record failed and skipped checks.
Before launch, rehearse rollback both with and without new orders and get merchant sign-off.

## Deployment boundaries

Use explicit application databases and reviewed migrations. Never synchronize a remote schema
at startup, write to a system schema or restore WordPress over Vendure. Preserve original media
privately. New branding requires merchant approval before public release.

## Verification

Review the active specification, plan and task dependencies before implementation. Test the
changed boundary, including negative cases. Reconcile amounts by currency and status, verify
media independently of WordPress and test customer ownership before enabling live writes.

## Governance

This constitution governs store work alongside the upstream rules in AGENTS.md. Propose
amendments with rationale, affected scenarios and transition steps. Obtain owner approval for
policy changes. Review compliance at planning and each release. Increment major for incompatible
rules, minor for new obligations and patch for clarifications. AGENT.md routes implementation.

**Version**: 1.0.0 | **Ratified**: 2026-12-31 | **Last Amended**: 2026-12-31
