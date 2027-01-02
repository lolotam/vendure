# XsellPoint Kuwait preview

Use the repo root for all commands. The upstream monorepo's docker-compose.yml is unrelated. The store installs published Vendure 3.9.0 packages matching the checkout; edits to framework source do not rebuild them. Node 24, npm and Python 3 are needed for the local path.

## Database selection

`store/database.js` resolves the database from environment variables and fails closed on missing or ambiguous settings.

| Situation | Selection |
| --- | --- |
| `DB_TYPE` unset and no `DB_*` remote fields | Local SQLite preview (`data/preview.sqlite`, ignored by git). SQLite needs only the admin and cookie secrets; a Compose `POSTGRES_PASSWORD` is ignored. |
| `DB_TYPE=sqlite` | Local SQLite preview. Remote `DB_*` fields are rejected. |
| `DB_TYPE=postgres` | Explicit PostgreSQL. Requires `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME` and `DB_PASSWORD`. Rejects reserved names (`postgres`, `template0`, `template1`). |
| `DB_TYPE=mysql` | Explicit MySQL via pinned `mysql2`. Requires the same five fields. Rejects system schemas (`mysql`, `information_schema`, `performance_schema`, `sys`) and names that are not plain identifiers. |

Any `DB_TYPE` other than the three above, or any remote field set without `DB_TYPE`, is rejected. Pass `POSTGRES_PASSWORD` and the secrets in the local `.env` only; remote settings belong in deployment secrets.

**Runtime and the standalone seed never synchronize the schema.** `server`, `worker`, `import` and `seed` always run with `synchronize: false` for every driver. Remote schema changes must go through reviewed, versioned migrations.

**`npm --prefix store run seed` is for an already migrated, fresh schema.** Run it once, before importing the catalog or starting runtime services. It sets the default channel to KWD only and creates the Kuwait country, tax and shipping zone, and zero-rated Standard tax. It does not configure shipping or payment methods, import products, or apply schema changes. An already seeded database is rejected.

**`init` is a disposable preview command.** It synchronizes the preview schema, then runs the same Kuwait seed.

- Local SQLite: use a fresh, disposable database only.
- PostgreSQL: `init` is accepted only when `ALLOW_DISPOSABLE_POSTGRES_INIT=true`, `NODE_ENV` is not `production`, and `DB_HOST` is the Compose service name `db` or a loopback address (`127.0.0.1`, `localhost`, `::1`). This is intended only for the fresh disposable Compose database below. Do not run it against any shared or production database.
- MySQL: `init` is prohibited; use reviewed migrations followed by `seed` instead.

## MySQL 8.4 bootstrap

Provision a fresh `utf8mb4` application schema. Run `npm --prefix store run migrate` with a dedicated migration account limited to that schema (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER`, `DROP`, `INDEX`, `REFERENCES`). Run migrations once at a time; a successful rerun applies nothing. The baseline uses static DDL from [`store/migrations/`](migrations/). MySQL DDL cannot be rolled back in a transaction: after a partial application, restore a backup or reprovision the empty schema rather than editing migration history or using `init`.

Switch to a separate account with only `SELECT`, `INSERT`, `UPDATE` and `DELETE` on that schema. For a fresh schema, run `npm --prefix store run seed` once; never reseed on upgrade. Pass each account via deployment secrets, not repository files.

### Private MySQL runtime roles

Use the same reviewed `store/Dockerfile` image for both supervised roles. Apply migrations before starting either role: the separate scheduler migration adds `scheduled_task_record` without changing the baseline. The roles use the same restricted runtime credentials and schema:

- **API**: `node index.js server`. Keep port 3000 behind the private access boundary, including the Admin API. Probe `GET /health` for HTTP 200 and `{"status":"ok"}`; it is API liveness only. Check the Shop API separately for KWD and catalog data.
- **Worker**: `node index.js worker`. Run one replica with no published port. It processes the database job queue and executes Vendure's scheduled housekeeping tasks. The API can request a task run but cannot execute one. Seed/import and the SQLite/PostgreSQL previews do not enable the scheduler.

Private MySQL orders cannot transition to checkout. Do not configure mail, payment or shipment integrations, accept live orders, or expose a public route during rehearsal. This setup is not deployment or release evidence.

Before upgrading, keep the prior image and a verified backup of the schema and assets. For rollback, stop both roles before restoring the prior image; don't overlap workers from different releases. The scheduler table is additive, but only keep the upgraded schema with the old image after rehearsing that combination. Otherwise restore the pre-upgrade backup as a set; do not drop the scheduler table or edit migration history as part of an image rollback.

### One private application container (Dokploy)

Use the existing application and MySQL services; do not create a separate worker service. Build `store/Dockerfile` with the repository root as the build context. Override the application container command in exec form to `["node", "private-service.js"]` (equivalent to `node private-service.js` from the image's `/app/store` working directory). The image's default command is unchanged. The supervisor starts exactly one `node index.js server` and one `node index.js worker`; it never migrates, seeds, or imports. Run any required migrations separately before startup, and seed only a fresh schema as described above.

- Use **one application replica**, a Docker restart policy that restarts on failure, and **stop-first** updates and rollbacks. Wait for the old container to stop before starting its replacement, so two workers never overlap. Send stop signals to the supervisor directly and allow at least 10 seconds before Docker forces termination. The supervisor forwards `SIGTERM` or `SIGINT` to both roles; an unexpected exit (even code zero) or a forced stop causes a nonzero supervisor exit. It allows eight seconds for graceful shutdown before sending `SIGKILL` to any remaining role.
- Inject `DB_TYPE=mysql`, `DB_HOST` (the private MySQL service DNS name), `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`, `ADMIN_PASSWORD`, and `COOKIE_SECRET` as runtime environment variables, using the restricted runtime account. The supervisor does not load an `.env` file. No repository secrets or migration credentials belong in the application's runtime environment.
- Mount a persistent volume at `/app/store/data/assets`, writable by the image's `node` user. Reuse it across image updates and include it in backups alongside the database.
- **Publish no ports and configure no domain, ingress, or proxy route.** The API binds IPv4 loopback (`127.0.0.1:3000`) inside the app container in this mode only. Probe from inside that container using an authorized Docker session:

```sh
docker exec "$APP_CONTAINER" node -e 'fetch("http://127.0.0.1:3000/health", {signal: AbortSignal.timeout(5000)}).then(async response => { if (!response.ok || (await response.json()).status !== "ok") throw new Error("Unhealthy API"); console.log("API is healthy"); }).catch(error => { console.error(error.message); process.exitCode = 1; });'
```

This confirms API liveness only; verify worker and scheduler processing separately. No rollout or release is implied by using this command.

### Opt-in Docker upgrade and rollback smoke test

On a disposable local Docker host, use Node 24 and a Docker CLI with access to `/var/run/docker.sock`. Have `mysql:8.4` and two reviewed `store/Dockerfile` images already loaded in that daemon. Pass the local image IDs or tags in this order (the tags below are examples):

```sh
node store/test/docker-upgrade-smoke xsellpoint:13a2724 xsellpoint:9cfc7e3
```

This test is not part of `npm --prefix store test`. It never builds or pulls images, publishes ports, or reads `store/.env`. It creates an internal network, a disposable MySQL database with separate scoped migration and runtime users, and an asset volume. It checks `/health`, the Shop API's KWD channel and exact 12,345-fils Arabic fixture, the served asset bytes, and completion of a reindex job before the upgrade, after the upgrade, after a candidate restart, and after rollback. It stops both roles before switching images, checks the candidate's worker handles a queued housekeeping task, and verifies that the migration history retains the scheduler migration on rollback. It removes only the containers, volumes and network created for this run.

This test covers image rollback on synthetic data. Backup recovery and managed deployment need separate verification.

### T007 rehearsal evidence · 2027-01-01

Built both images from the repository root with `docker build -f store/Dockerfile`. The destination host passed the smoke test above on an internal network with MySQL 8.4.13 and no published ports. The baseline was `13a2724` and the candidate was `9cfc7e3`. The earlier image could read the upgraded schema after rollback. A separate manual rehearsal restored the 92 baseline tables into a second disposable schema, checked the fixture and asset backup, and confirmed that checkout was blocked on the candidate. The search job and manually triggered housekeeping job stayed pending with the worker stopped. Both completed in one attempt and stayed complete across restart.

The dedicated managed MySQL service passed a separate migration check over private service DNS. Both migrations applied to the empty application schema (93 tables), and a rerun reported no pending migrations. The migration and runtime accounts had nine and four schema privileges respectively. Both were locked after verification. No seed or fixture was written to that service.

### T007 private service checks · 2027-01-02

The previous test images were no longer in the destination Docker cache. A fresh build from `1880b22` was archived privately, removed from Docker and loaded again with the same image ID. On a disposable internal network, the restored image served the Arabic fixture and its asset. The supervisor candidate bound port 3000 to container loopback only. Stopping its worker caused the supervisor to shut down the API and exit with an error. Docker restarted the container once. Both roles returned, and the reindex and scheduled housekeeping jobs each completed in one attempt before and after restart.

Dokploy now has the store build path, asset volume, private command, runtime settings and health probe. The managed database was seeded **once** with the restricted runtime account. Keep the migration account locked between migrations. A one-off loopback check against that service returned HTTP 200 on `/health`, KWD as the only currency, and zero products. Do not seed it again.

**T007 remains open.** Verify the supervised rollout, persistent assets, restart and rollback under Dokploy. Images predating the supervisor cannot use the new command. For those images, stop the managed app and rehearse the previous two-role configuration on an isolated network. Review the existing bootstrap account's system-schema grants before launch. Keep WordPress authoritative.

## Fresh local preview

Create store/.env from store/.env.example with different random secrets (at least 32 bytes each). Keep the file private. The snapshot and database are ignored by git. Do not initialize an existing database: `init` uses TypeORM synchronization **before** the seed checks for existing data, not versioned migrations.

```sh
npm ci --prefix store
python3 -I store/snapshot.py
npm --prefix store run init
npm --prefix store run import
npm --prefix store start
```

Open http://127.0.0.1:3000/ and use a second terminal for `npm --prefix store test` and `node store/verify.js`. On subsequent starts use only the last start command. Don't run the native and container servers on the same port.

## Isolated Docker staging (disposable PostgreSQL)

Requires Docker Compose v2 and a fresh PostgreSQL volume. Prepare store/.env and store/data/woo.json as above. This stack binds only to loopback. Do not expose it directly to the internet. The Compose file explicitly selects `DB_TYPE=postgres` and passes `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME` and `DB_PASSWORD` (from `POSTGRES_PASSWORD`).

Fresh bootstrap is a separate, explicit, one-shot profile. It is never part of `up`, and is guarded by the disposable flag and local host check described above. Run it once against a fresh volume, then start the runtime services with synchronization disabled:

```sh
shop() { docker compose --env-file store/.env -f compose.store.yml "$@"; }
shop config --quiet
shop build server worker importer bootstrap
shop up -d db
shop run --rm bootstrap
shop run --rm importer
shop up -d server worker
shop ps
curl -fsS http://127.0.0.1:3000/health
node store/verify.js
```

If startup fails, inspect `shop logs server db worker`. `shop down` stops the stack without deleting named volumes. Do not use `down -v` to recover data. Back up PostgreSQL and assets together and test restoring them before any upgrade.

## Pull request checks

`.github/workflows/xsellpoint.yml` runs store tests, storefront syntax and the Docker image build. The store job provisions a disposable, loopback-only MySQL 8.4 service with fixture-only credentials. It verifies clean migration and no-op rerun, independent Kuwait seeding, runtime privilege denial, Arabic and KWD fils after restart, the API liveness response, a denied checkout transition, and one real search-index job plus one synthetic scheduled task handled by the worker. The API queues the scheduler probe without executing it; the probe has no external side effects. Plain `npm --prefix store test` skips MySQL unless `XSP_TEST_MYSQL_PORT` points to a dedicated local fixture provisioned as in CI. Never use an existing database for that test.

## Migration boundaries

- The public Store API snapshot is not a full WooCommerce backup. A failed download leaves the prior snapshot untouched. Import into an empty Kuwait store, one importer at a time. This is insert-only by Woo ID, not ongoing synchronization. If interrupted after variant creation, verify prices and stock before trusting a rerun; an existing variant is skipped. Use a fresh staging database for a new snapshot.
- The preview uses one variant per listing, a primary image URL on WordPress, plain-text descriptions and category slugs. Product text is not translated. Verify the four child variations, galleries, promotions, inventory and translations against a WooCommerce export. Transfer media to durable storage and map old product URLs before retiring WordPress. The shop uses the products query, not the search index.
- KWD is stored in fils. The Kuwait zone and zero tax rate are preview defaults. Confirm actual tax, delivery fees and service areas. Collect governorate, area, block, street, building, apartment and +965 contact number at checkout. Stock is zero and there are no shipping or payment methods.
- Bookeey: obtain the merchant web integration specification and sandbox account. Use server-calculated totals, a unique order attempt and a hosted payment redirect. Verify status server-to-server against merchant, order, currency and exact fils before settling once. Never trust a browser return alone. Test success, cancellation, duplicate notification, timeout, mismatched amount and refund before enabling live credentials.
- Before cutover: configure migrations, backups, scheduler, HTTPS, trusted proxy, secure cookies, rate limits, restricted Admin API access, email, redirects and monitoring. Reconcile a final snapshot during an order freeze, test purchase and refund, and retain WordPress as rollback. Remove noindex only at launch.
