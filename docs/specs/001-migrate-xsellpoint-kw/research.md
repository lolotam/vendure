# Preflight evidence · 2026-12-31

Counts are observations, not constants for a later migration. Only aggregate business data was queried. No database dump, customer export or service deployment was performed during planning.

| Observation | Decision and rejected alternative |
| --- | --- |
| WordPress uses InnoDB. Use the site-specific PHP binary and socket. | Use a consistent read-only snapshot of the database behind phpMyAdmin, not an interactive browser export or direct import into Vendure tables. |
| Published IDs exist above the preview maximum. The public listing count differs from the database. | Compare **sets** at the same instant, not just counts. Higher IDs do not prove the rest match. Do not publish previously private content. |
| High-performance order storage is enabled. Account, order and refund counts are distinct. | Read authoritative order tables and line items. Do not count the refund as a sale, import mirror posts twice or classify every user as a customer. |
| The media library includes SVGs and reused assets. | Inventory originals and derivatives separately. Reject unsafe SVG delivery. A gallery-only export would omit logos and landing artwork. |
| Source: KWD with one display decimal, flat-rate and free-shipping methods. Verify policies at freeze. | Read raw prices as decimal strings and capture effective offset, fee thresholds, conditions and exceptions. Never infer actual fees or tax liability from the preview. |
| Dokploy is configured for the root Dockerfile on master, but the store uses `store/Dockerfile`. | Test an authorized release artifact before changing deployment. Mismatch is a likely blocker, not a confirmed build-log diagnosis. No implicit push or DNS switch. |
| The destination uses MySQL 8.4. The observed default schema is reserved. | Provision a separate application schema and account. Never initialize or restore over `mysql`. Existing `compose.store.yml` is PostgreSQL; do not launch that as a third database by mistake. |
| Openinary has persistent mounts. A separate backup service exists. | Confirm API version, connected-bucket support and storage permissions. Backup storage is not approved public delivery storage. A folder name is not bucket isolation. |

## References and limits

- Kuwait reference store, revision ec7f3bf: `src/lib/checkoutMoney.ts`, `src/lib/regionsData.ts`, `src/pages/Checkout.tsx` inform fils arithmetic, bilingual governorate → area selection and +965 input. Do not reuse branding, synthetic activity, fees or unrelated data.
- [Openinary upload guide](https://github.com/openinary/openinary/blob/main/apps/docs/src/content/reference/files/upload.mdx) and [Dokploy application API](https://docs.dokploy.com/docs/api/application). Check deployed contracts against documentation before writes.
- Bookeey plugin directory and hero customization exist. Merchant sandbox contract, new image-model availability, live storage credentials, application error logs, exact per-zone charges and restore timings are not verified. These are execution prerequisites, not completed features.
