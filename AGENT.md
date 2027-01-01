# XsellPoint implementation guide

Read [the constitution](.specify/memory/constitution.md) and resolve the current feature with
`.specify/scripts/bash/check-prerequisites.sh --json --require-tasks --include-tasks`.
Follow [the task list](docs/specs/001-migrate-xsellpoint-kw/tasks.md) in dependency order.
For new features use the project-local `speckit-*` skills and Bash scripts. Keep the active
feature in `.specify/feature.json`; a branch name is not a feature path.

## Seven release gates

| Phase | Before marking complete |
| --- | --- |
| 1 — Infrastructure | Prove a private build, scoped database access, worker processing, restart and rollback. |
| 2 — Recovery | Restore a consistent copy in isolation and reproduce every table count. |
| 3 — Catalog | Reconcile source IDs, SKUs, fils, variants, stock and media with the old host blocked. |
| 4 — History | Prove customer isolation, historical totals and one fulfillment owner per open order. |
| 5 — Storefront | Test bilingual editing, rollback, RTL, checkout and Kuwait delivery boundaries. |
| 6 — Bookeey | Demonstrate one settlement per verified transaction and reconcile sandbox refunds. |
| 7 — Release | Record rehearsal, approval, final delta and rollback evidence before changing traffic. |

See [the plan](docs/specs/001-migrate-xsellpoint-kw/plan.md) for phase procedures and
[acceptance scenarios](docs/specs/001-migrate-xsellpoint-kw/quickstart.md) for pass criteria.
Store private evidence outside git. Never count the public WooCommerce snapshot as a full backup.

## Delivery

Use Cockpit OpenRouter DeepSeek at high effort for implementation. If unavailable, use
Cockpit DeepInfra DeepSeek and report the switch. Keep the parent as reviewer. Give each
implementer a bounded task and only the data needed. Review the diff, run `npm --prefix store test`
and relevant integration tests, then submit CI. Merge only the reviewed revision with passing
checks and required approvals. A merge is not permission to move live traffic.
