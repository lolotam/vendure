const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const mysql = require('mysql2/promise');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Sqlite = require('better-sqlite3');
const { DEFAULT_SQLITE_DATABASE } = require('../database');

const entry = require.resolve('../index');
const env = {
    DB_TYPE: 'sqlite',
    ADMIN_PASSWORD: 'synthetic-admin-secret-for-testing',
    COOKIE_SECRET: 'synthetic-cookie-secret-for-testing',
};

function workspace(t) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'vendure-staging-'));
    t.after(() => fs.rmSync(cwd, { force: true, recursive: true }));
    fs.mkdirSync(path.join(cwd, 'data'));
    function run(args, expectedFailure, env) {
        const result = spawnSync(process.execPath, args, {
            cwd,
            env,
            encoding: 'utf8',
            timeout: 30_000,
        });
        if (result.error) throw result.error;
        const output = result.stdout + result.stderr;
        assert.equal(result.status, expectedFailure ? 1 : 0, output);
        if (expectedFailure) assert.match(output, expectedFailure);
        return output;
    }
    return { cwd, run };
}

function fixture(t) {
    const { cwd, run } = workspace(t);
    const filename = path.join(cwd, DEFAULT_SQLITE_DATABASE);
    function read(sql) {
        const db = new Sqlite(filename, { readonly: true, fileMustExist: true });
        try {
            return db.prepare(sql).all();
        } finally {
            db.close();
        }
    }
    return {
        cwd,
        command: (mode, expectedFailure) => run([entry, mode], expectedFailure, env),
        script: (source) => run(['-e', source], undefined, env),
        read,
        exec(sql) {
            const db = new Sqlite(filename, { fileMustExist: true });
            try {
                db.exec(sql);
            } finally {
                db.close();
            }
        },
        schema: () => read('SELECT * FROM sqlite_schema ORDER BY name'),
    };
}

const setup = `
    const assert = require('node:assert/strict');
    const { createConfig } = require(${JSON.stringify(entry)});
    const v = require(${JSON.stringify(require.resolve('@vendure/core'))});
`;

function assertKuwait(database) {
    assert.deepEqual(
        database.read('SELECT code, enabled FROM region'),
        [{ code: 'KW', enabled: 1 }],
    );
    assert.deepEqual(
        database.read(`
            SELECT c.defaultCurrencyCode, c.availableCurrencyCodes, tax.name AS tax, ship.name AS shipping
            FROM channel c
            JOIN zone tax ON c.defaultTaxZoneId = tax.id
            JOIN zone ship ON c.defaultShippingZoneId = ship.id
        `),
        [{ defaultCurrencyCode: 'KWD', availableCurrencyCodes: 'KWD', tax: 'Kuwait', shipping: 'Kuwait' }],
    );
    assert.deepEqual(
        database.read(`
            SELECT category.name AS category, zone.name AS zone, rate.enabled, rate.value
            FROM tax_rate rate
            JOIN tax_category category ON rate.categoryId = category.id
            JOIN zone ON rate.zoneId = zone.id
        `),
        [{ category: 'Standard', zone: 'Kuwait', enabled: 1, value: 0 }],
    );
    assert.deepEqual(
        database.read(`
            SELECT zone.name, region.code
            FROM zone_members_region members
            JOIN zone ON members.zoneId = zone.id
            JOIN region ON members.regionId = region.id
        `),
        [{ name: 'Kuwait', code: 'KW' }],
    );
    assert.deepEqual(database.read('SELECT id FROM shipping_method'), []);
    assert.deepEqual(database.read('SELECT id FROM payment_method'), []);
}

test('standalone seed rejects an unmigrated SQLite database without creating tables', (t) => {
    const database = fixture(t);
    database.command('seed', /DB schema|no such table/);
    assert.deepEqual(database.schema(), []);
});

test('disposable SQLite init creates the preview schema and seeds Kuwait', (t) => {
    const database = fixture(t);
    database.command('init');
    assertKuwait(database);
});

test('standalone Kuwait seed preserves a prepared SQLite schema and KWD fils survive API restart', (t) => {
    const database = fixture(t);
    // Build only the fixture schema; this is not a deployable migration.
    database.script(`${setup}
        const { DataSource } = require(${JSON.stringify(require.resolve('typeorm'))});
        (async () => {
            const config = await v.preBootstrapConfig(createConfig(process.env, 'seed'));
            const db = await new DataSource({ ...config.dbConnectionOptions, synchronize: true }).initialize();
            await db.destroy();
        })().catch(error => { console.error(error); process.exitCode = 1; });
    `);
    database.exec('ALTER TABLE zone ADD COLUMN staging_schema_sentinel TEXT');
    const schema = database.schema();
    assert.deepEqual(database.read('SELECT id FROM region'), []);

    database.exec(`
        CREATE TRIGGER reject_fixture_tax BEFORE INSERT ON tax_rate
        BEGIN SELECT RAISE(ABORT, 'fixture tax failure'); END;
    `);
    database.command('seed', /fixture tax failure/);
    for (const table of ['region', 'zone', 'tax_category', 'tax_rate']) {
        assert.deepEqual(database.read(`SELECT id FROM ${table}`), []);
    }
    database.exec('DROP TRIGGER reject_fixture_tax');

    database.command('seed');
    assertKuwait(database);
    database.command('seed', /Only seed a fresh database/);
    assertKuwait(database);

    fs.writeFileSync(path.join(database.cwd, 'data/woo.json'), JSON.stringify([{
        id: 7001,
        name: 'Synthetic Kuwait listing',
        sku: 'FIXTURE-7001',
        description: 'Synthetic staging fixture',
        prices: { currency_code: 'KWD', currency_minor_unit: 3, price: '12345' },
        images: [],
        categories: [],
        type: 'simple',
        is_in_stock: true,
        is_purchasable: true,
    }]));
    database.command('import');
    assert.deepEqual(database.read('SELECT currencyCode, price FROM product_variant_price'), [
        { currencyCode: 'KWD', price: 12345 },
    ]);

    const verifyShop = `${setup}
        (async () => {
            const config = createConfig(process.env, 'server');
            config.apiOptions.port = 0;
            const app = await v.bootstrap(config);
            try {
                const response = await fetch((await app.getUrl()) + '/shop-api', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ query: '{ product(slug: "woo-7001") { variants { sku currencyCode price priceWithTax } } }' }),
                    signal: AbortSignal.timeout(5000),
                });
                assert.equal(response.status, 200);
                assert.deepEqual(await response.json(), {
                    data: { product: { variants: [{ sku: 'FIXTURE-7001', currencyCode: 'KWD', price: 12345, priceWithTax: 12345 }] } },
                });
            } finally {
                await app.close();
            }
        })().catch(error => { console.error(error); process.exit(1); });
    `;
    database.script(verifyShop);
    database.script(verifyShop);
    assert.deepEqual(database.schema(), schema);
});

const mysqlPort = process.env.XSP_TEST_MYSQL_PORT;
const mysqlTestOptions = {
    skip: !mysqlPort && 'requires the dedicated MySQL 8.4 fixture',
    timeout: 120_000,
};
const baselineMigration = 'MySqlBaseline1798822470238';
const schedulerMigration = 'MySqlScheduler1798822470239';
const migrationHistory = 'SELECT id, timestamp, name FROM migrations ORDER BY id';

test('only MySQL enables the scheduler plugin, with execution restricted to the worker runtime', () => {
    const { createConfig } = require('../index');
    const { DefaultSchedulerPlugin } = require('@vendure/core');
    const remote = { ...env, DB_HOST: '127.0.0.1', DB_PORT: '12345', DB_NAME: 'fixture', DB_USERNAME: 'fixture', DB_PASSWORD: 'fixture' };
    for (const settings of [env, { ...remote, DB_TYPE: 'postgres' }]) {
        for (const mode of ['server', 'worker']) {
            assert.ok(!createConfig(settings, mode).plugins.includes(DefaultSchedulerPlugin));
        }
    }
    for (const mode of ['server', 'worker', 'migrate', 'seed', 'import']) {
        const config = createConfig({ ...remote, DB_TYPE: 'mysql' }, mode);
        assert.equal(config.plugins.includes(DefaultSchedulerPlugin), ['server', 'worker', 'migrate'].includes(mode), mode);
        assert.equal(config.dbConnectionOptions.synchronize, false);
        if (mode === 'server' || mode === 'worker') {
            assert.equal(config.schedulerOptions.runTasksInWorkerOnly, true);
        }
    }
});

async function mysqlFixture(t) {
    assert.match(mysqlPort, /^\d{1,5}$/);
    assert.ok(+mysqlPort >= 1024 && +mysqlPort <= 65535 && +mysqlPort !== 3306);
    const { cwd, run } = workspace(t);
    const host = '127.0.0.1';
    const root = await mysql.createConnection({
        host, port: +mysqlPort, user: 'root', password: 'disposable-xsellpoint-test-root',
        database: 'xspdisposableci', connectTimeout: 5000,
    });
    const cleanup = [];
    t.after(async () => {
        const errors = [];
        for (const close of cleanup.reverse()) {
            try { await close(); } catch (error) { errors.push(error); }
        }
        await root.end();
        if (errors.length) throw new AggregateError(errors, 'Could not clean up MySQL fixture');
    });
    const [[server]] = await root.query('SELECT VERSION() AS version');
    assert.match(server.version, /^8\.4\./);

    const suffix = randomBytes(8).toString('hex');
    const schema = `xspstore${suffix}`;
    const runtimeUser = `xspapp${suffix}`;
    const migrationUser = `xspddl${suffix}`;
    const runtimePassword = randomBytes(24).toString('hex');
    const migrationPassword = randomBytes(24).toString('hex');
    const accounts = [runtimeUser, migrationUser].map(user => `'${user}'@'%'`);
    await root.query(`CREATE DATABASE \`${schema}\` CHARACTER SET utf8mb4`);
    cleanup.push(() => root.query(`DROP DATABASE \`${schema}\``));
    for (const [i, password] of [runtimePassword, migrationPassword].entries()) {
        await root.query(`CREATE USER ${accounts[i]} IDENTIFIED BY ?`, [password]);
        cleanup.push(() => root.query(`DROP USER ${accounts[i]}`));
    }
    await root.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${schema}\`.* TO ${accounts[0]}`);
    await root.query(`GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
        ON \`${schema}\`.* TO ${accounts[1]}`);
    const runtimeEnv = {
        ...env,
        DB_TYPE: 'mysql', DB_HOST: host, DB_PORT: mysqlPort, DB_NAME: schema,
        DB_USERNAME: runtimeUser, DB_PASSWORD: runtimePassword,
    };
    const migrationEnv = { ...runtimeEnv, DB_USERNAME: migrationUser, DB_PASSWORD: migrationPassword };
    const command = (mode, settings = runtimeEnv, expectedFailure) => run([entry, mode], expectedFailure, settings);
    const script = (source, settings = runtimeEnv) => run(['-e', `${setup}\n${source}`], undefined, settings);
    const runtime = await mysql.createConnection({
        host, port: +mysqlPort, user: runtimeUser, password: runtimePassword, database: schema,
    });
    cleanup.push(() => runtime.end());
    const read = async sql => (await runtime.query(sql))[0];
    const connectMigrator = () => mysql.createConnection({
        host, port: +mysqlPort, user: migrationUser, password: migrationPassword, database: schema,
    });
    return { cwd, schema, suffix, root, cleanup, runtimeEnv, migrationEnv, command, script, read, connectMigrator };
}

const mysqlListingName = 'منتج كويتي تجريبي 🧪';

function writeMysqlCatalog(cwd) {
    fs.writeFileSync(path.join(cwd, 'data/woo.json'), JSON.stringify([{
        id: 7001, name: mysqlListingName, sku: 'FIXTURE-7001', description: 'وصف تجريبي',
        prices: { currency_code: 'KWD', currency_minor_unit: 3, price: '12345' },
        images: [], categories: [], type: 'simple', is_in_stock: true, is_purchasable: true,
    }]));
}

async function assertMysqlKuwait(read) {
    assert.deepEqual(await read('SELECT code, enabled FROM region'), [{ code: 'KW', enabled: 1 }]);
    assert.deepEqual(await read(`SELECT c.defaultCurrencyCode, c.availableCurrencyCodes, tax.name AS tax, ship.name AS shipping
        FROM channel c JOIN zone tax ON c.defaultTaxZoneId = tax.id JOIN zone ship ON c.defaultShippingZoneId = ship.id`), [
        { defaultCurrencyCode: 'KWD', availableCurrencyCodes: 'KWD', tax: 'Kuwait', shipping: 'Kuwait' },
    ]);
}

function assertNoPendingMysqlMigrations(command, migrationEnv) {
    const rerun = command('migrate', migrationEnv);
    assert.match(rerun, /No pending migrations/);
    assert.doesNotMatch(rerun, /schema does not match|Successfully ran migration/i);
}

test('disposable MySQL migrates, seeds, serves health and runs one search job and scheduled task with scoped grants', mysqlTestOptions, async (t) => {
    const { cwd, schema, suffix, root, cleanup, runtimeEnv, migrationEnv, command, script, read, connectMigrator } = await mysqlFixture(t);
    const outside = `xspoutside${suffix}`;
    await root.query(`CREATE DATABASE \`${outside}\` CHARACTER SET utf8mb4`);
    cleanup.push(() => root.query(`DROP DATABASE \`${outside}\``));
    await root.query(`CREATE TABLE \`${outside}\`.sentinel (id INT PRIMARY KEY)`);

    const schedulerProbe = `
        const { setTimeout: delay } = require('node:timers/promises');
        const probeId = 'staging-scheduler-probe';
        let executions = 0;
        function probeConfig(mode) {
            const config = createConfig(process.env, mode);
            v.DefaultSchedulerPlugin.init({ manualTriggerCheckInterval: 100 });
            config.schedulerOptions.tasks = [new v.ScheduledTask({
                id: probeId,
                // Keep cron delivery outside the manual-trigger test window, even at an hour boundary.
                schedule: '0 ' + ((new Date().getUTCHours() + 12) % 24) + ' * * *',
                timezone: 'UTC',
                timeout: 1000,
                execute: async ({ injector }) => ({
                    worker: injector.get(v.ProcessContext).isWorker,
                    executions: ++executions,
                }),
            })];
            return config;
        }
        async function probeStatus(app) {
            const task = (await app.get(v.SchedulerService).getTaskList()).find(item => item.id === probeId);
            assert.ok(task, 'Scheduler probe was not registered');
            return task;
        }
    `;
    assert.deepEqual(await read('SHOW TABLES'), []);
    command('seed', runtimeEnv, /DB schema|doesn't exist/);
    assert.deepEqual(await read('SHOW TABLES'), []);
    command('migrate', migrationEnv);
    const history = await read(migrationHistory);
    assert.deepEqual(history.map(row => row.name), [baselineMigration, schedulerMigration]);
    assert.deepEqual(await read('SELECT code FROM region'), []);
    assert.deepEqual(await read('SELECT id FROM channel'), []);
    const schemaSql = async () => {
        const tables = (await read('SHOW TABLES')).map(row => Object.values(row)[0]);
        return Promise.all(tables.sort().map(async table => {
            const [row] = await read(`SHOW CREATE TABLE \`${table}\``);
            return row['Create Table'].replace(/ AUTO_INCREMENT=\d+/g, '');
        }));
    };
    const baseline = await schemaSql();
    assertNoPendingMysqlMigrations(command, migrationEnv);
    assert.deepEqual(await read(migrationHistory), history);
    assert.deepEqual(await schemaSql(), baseline);

    const denied = { code: 'ER_TABLEACCESS_DENIED_ERROR' };
    await assert.rejects(read('CREATE TABLE ddl_denied (id INT)'), denied);
    await assert.rejects(read('ALTER TABLE product ADD COLUMN ddl_denied INT'), denied);
    await assert.rejects(read(`SELECT id FROM \`${outside}\`.sentinel`), denied);
    await assert.rejects(read(`INSERT INTO \`${outside}\`.sentinel VALUES (1)`), denied);
    const migrator = await connectMigrator();
    cleanup.push(() => migrator.end());
    await assert.rejects(migrator.query(`SELECT id FROM \`${outside}\`.sentinel`), denied);
    await assert.rejects(migrator.query(`ALTER TABLE \`${outside}\`.sentinel ADD COLUMN ddl_denied INT`), denied);
    command('seed');
    await assertMysqlKuwait(read);
    command('seed', runtimeEnv, /Only seed a fresh database/);

    writeMysqlCatalog(cwd);
    command('import');
    assert.deepEqual(await read('SELECT id FROM job_record'), []);
    assert.deepEqual(await read('SELECT id FROM product_variant'), [{ id: 1 }]);

    function shop(enqueue) {
        script(`${schedulerProbe}
        (async () => {
            const config = ${enqueue} ? probeConfig('server') : createConfig(process.env, 'server');
            config.apiOptions.hostname = '127.0.0.1';
            config.apiOptions.port = 0;
            const app = await v.bootstrap(config);
            try {
                const base = await app.getUrl();
                const health = await fetch(base + '/health', { signal: AbortSignal.timeout(5000) });
                assert.equal(health.status, 200);
                assert.deepEqual(await health.json(), { status: 'ok' });
                async function post(api, query, cookie, variables) {
                    const response = await fetch(base + '/' + api, {
                        method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
                        body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(5000),
                    });
                    assert.equal(response.status, 200);
                    const body = await response.json();
                    assert.equal(body.errors, undefined, JSON.stringify(body));
                    return { data: body.data, cookies: response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') };
                }
                const { data } = await post('shop-api', '{ product(slug: "woo-7001") { name description variants { sku currencyCode price priceWithTax } } }');
                assert.deepEqual(data.product, {
                    name: ${JSON.stringify(mysqlListingName)}, description: 'وصف تجريبي',
                    variants: [{ sku: 'FIXTURE-7001', currencyCode: 'KWD', price: 12345, priceWithTax: 12345 }],
                });
                if (${enqueue}) {
                    const login = await post('admin-api', 'mutation($password: String!) { login(username: "admin", password: $password) { __typename } }',
                        null, { password: process.env.ADMIN_PASSWORD });
                    assert.equal(login.data.login.__typename, 'CurrentUser');
                    const job = await post('admin-api', 'mutation { reindex { id state queueName } }', login.cookies);
                    assert.deepEqual(job.data.reindex, { id: '1', state: 'PENDING', queueName: 'update-search-index' });
                    const draft = await post('admin-api', 'mutation { createDraftOrder { id } }', login.cookies);
                    const checkout = await post('admin-api', 'mutation($id: ID!) { transitionOrderToState(id: $id, state: "ArrangingPayment") { __typename ... on OrderStateTransitionError { transitionError } } }',
                        login.cookies, { id: draft.data.createDraftOrder.id });
                    assert.deepEqual(checkout.data.transitionOrderToState, {
                        __typename: 'OrderStateTransitionError', transitionError: 'Checkout is disabled in private rehearsal',
                    });
                    assert.deepEqual(await app.get(v.SchedulerService).runTask(probeId), { success: true });
                    await delay(750);
                    assert.equal(executions, 0, 'API must not execute a scheduler task');
                    assert.equal((await probeStatus(app)).lastExecutedAt, null);
                }
            } finally {
                await app.close();
            }
        })().catch(error => { console.error(error); process.exit(1); });`);
    }

    shop(true);
    const jobs = () => read('SELECT id, queueName, state, attempts FROM job_record');
    assert.deepEqual(await jobs(), [{ id: 1, queueName: 'update-search-index', state: 'PENDING', attempts: 0 }]);
    script(`${schedulerProbe}
    (async () => {
        const worker = await v.bootstrapWorker(probeConfig('worker'));
        try {
            await worker.startJobQueue();
            const db = worker.app.get(v.TransactionalConnection).rawConnection;
            const deadline = Date.now() + 15000;
            let job;
            let probe;
            while (Date.now() < deadline) {
                [job] = await db.query('SELECT state, error FROM job_record WHERE id = 1');
                assert.notEqual(job.state, 'FAILED', job.error);
                probe = await probeStatus(worker.app);
                if (job.state === 'COMPLETED' && probe.lastExecutedAt) break;
                await delay(100);
            }
            assert.equal(job?.state, 'COMPLETED', 'Search index job did not complete');
            assert.ok(probe?.lastExecutedAt, 'Scheduler probe did not complete');
            assert.deepEqual(probe.lastResult, { worker: true, executions: 1 });
            await delay(350);
            assert.equal(executions, 1, 'Worker must execute the trigger only once');
        } finally {
            await worker.app.close();
        }
    })().catch(error => { console.error(error); process.exit(1); });`);
    assert.deepEqual(await jobs(), [{ id: 1, queueName: 'update-search-index', state: 'COMPLETED', attempts: 1 }]);
    assert.deepEqual(await read('SELECT sku, productName FROM search_index_item'), [{ sku: 'FIXTURE-7001', productName: mysqlListingName }]);
    shop(false);
    assert.deepEqual(await schemaSql(), baseline);
    assert.deepEqual(await read(migrationHistory), history);

    await root.query(`ALTER TABLE \`${schema}\`.product ADD COLUMN staging_schema_drift INT`);
    const drifted = await schemaSql();
    assert.notDeepEqual(drifted, baseline);
    const drift = command('migrate', migrationEnv, /schema does not match/i);
    assert.match(drift, /staging_schema_drift/);
    assert.doesNotMatch(drift, /No pending migrations|Successfully ran migration/i);
    assert.deepEqual(await schemaSql(), drifted);
    assert.deepEqual(await read(migrationHistory), history);

    await migrator.query('RENAME TABLE product TO staging_missing_product');
    const missingProductSchema = await schemaSql();
    const preservedProducts = await read('SELECT * FROM staging_missing_product');
    assert.equal(preservedProducts.length, 1);
    assert.deepEqual(await read(migrationHistory), history);
    const missingProduct = command('migrate', migrationEnv, /missing required base table: product/i);
    assert.doesNotMatch(missingProduct, /No pending migrations|Successfully ran migration/i);
    assert.deepEqual(await schemaSql(), missingProductSchema);
    assert.deepEqual(await read('SELECT * FROM staging_missing_product'), preservedProducts);
    assert.deepEqual(await read(migrationHistory), history);
});

test('disposable MySQL upgrades a seeded baseline by applying only the scheduler migration', mysqlTestOptions, async (t) => {
    const { cwd, migrationEnv, command, script, read } = await mysqlFixture(t);
    assert.deepEqual(await read('SHOW TABLES'), []);
    const baselinePath = require.resolve('../migrations/1798822470238-MySqlBaseline');
    script(`
        const { ${baselineMigration} } = require(${JSON.stringify(baselinePath)});
        (async () => {
            const config = createConfig(process.env, 'seed');
            config.dbConnectionOptions.migrations = [${baselineMigration}];
            const applied = await v.runMigrations(config, {
                onDiagnostic: diagnostic => assert.fail(diagnostic.lines.join('\\n')),
            });
            assert.deepEqual(applied, [${JSON.stringify(baselineMigration)}]);
        })().catch(error => { console.error(error); process.exitCode = 1; });
    `, migrationEnv);

    const tables = async () => (await read('SHOW TABLES')).map(row => Object.values(row)[0]).sort();
    const baselineTables = await tables();
    assert.ok(!baselineTables.includes('scheduled_task_record'));
    const history = await read(migrationHistory);
    assert.deepEqual(history.map(row => row.name), [baselineMigration]);

    command('seed');
    await assertMysqlKuwait(read);
    writeMysqlCatalog(cwd);
    command('import');
    assert.deepEqual(await read(`SELECT v.sku, p.currencyCode, p.price FROM product_variant v
        JOIN product_variant_price p ON p.variantId = v.id`), [
        { sku: 'FIXTURE-7001', currencyCode: 'KWD', price: 12345 },
    ]);
    const data = () => Promise.all([
        'channel', 'region', 'zone', 'tax_category', 'tax_rate',
        'product', 'product_translation', 'product_variant', 'product_variant_price',
    ].map(table => read(`SELECT * FROM ${table} ORDER BY id`)));
    const seededData = await data();

    const upgrade = command('migrate', migrationEnv);
    assert.deepEqual(upgrade.match(/^Successfully ran migration: .*$/gm), [
        `Successfully ran migration: ${schedulerMigration}`,
    ]);
    assert.doesNotMatch(upgrade, /No pending migrations|schema does not match/i);
    const upgradedHistory = await read(migrationHistory);
    assert.deepEqual(upgradedHistory.map(row => row.name), [baselineMigration, schedulerMigration]);
    assert.deepEqual(upgradedHistory.slice(0, 1), history);

    async function assertUpgradedDatabase() {
        assert.deepEqual(await tables(), [...baselineTables, 'scheduled_task_record'].sort());
        assert.deepEqual(await read('SELECT id FROM scheduled_task_record'), []);
        assert.deepEqual(await data(), seededData);
        await assertMysqlKuwait(read);
    }
    await assertUpgradedDatabase();
    assertNoPendingMysqlMigrations(command, migrationEnv);
    assert.deepEqual(await read(migrationHistory), upgradedHistory);
    await assertUpgradedDatabase();
});
