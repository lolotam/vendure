const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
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

function fixture(t) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'vendure-staging-'));
    t.after(() => fs.rmSync(cwd, { force: true, recursive: true }));
    fs.mkdirSync(path.join(cwd, 'data'));
    const filename = path.join(cwd, DEFAULT_SQLITE_DATABASE);
    function run(args, expectedFailure) {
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
    }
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
        command: (mode, expectedFailure) => run([entry, mode], expectedFailure),
        script: (source) => run(['-e', source]),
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
