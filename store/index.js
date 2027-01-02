require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const v = require('@vendure/core');
const { AssetServerPlugin } = require('@vendure/asset-server-plugin');
const express = require('express');
const { resolveDatabase, connectionOptions } = require('./database');
const { PRIVATE_SERVICE_FLAG, resolvePrivateDatabase } = require('./private-service');
const { seedKuwait } = require('./seed');

class FilsStrategy extends v.DefaultMoneyStrategy {
    precision = 3;
}

const privateOrderGuard = {
    onTransitionStart(_from, to) {
        if (to === 'ArrangingPayment') return 'Checkout is disabled in private rehearsal';
    },
};

function createConfig(env, mode = 'server') {
    const privateService = env[PRIVATE_SERVICE_FLAG] !== undefined;
    const database = privateService ? resolvePrivateDatabase(env, mode) : resolveDatabase(env, mode);
    const privateMySql = database.type === 'mysql';
    // One-shot seed and import use bootstrapWorker too, but must never poll scheduler triggers.
    const withScheduler = privateMySql && ['server', 'worker', 'migrate'].includes(mode);
    if (!env.ADMIN_PASSWORD || !env.COOKIE_SECRET)
        throw Error('Missing store secrets');
    return {
        apiOptions: {
            hostname: privateService || database.type === 'sqlite' ? '127.0.0.1' : '0.0.0.0',
            port: 3000,
            adminApiPath: 'admin-api',
            shopApiPath: 'shop-api',
            cors: false,
            middleware: [
                {
                    route: '/',
                    handler: express.static(
                        path.resolve(__dirname, '../storefront'),
                    ),
                },
            ],
        },
        authOptions: {
            tokenMethod: 'cookie',
            cookieOptions: { secret: env.COOKIE_SECRET, sameSite: 'lax' },
            superadminCredentials: {
                identifier: 'admin',
                password: env.ADMIN_PASSWORD,
            },
        },
        dbConnectionOptions: connectionOptions(database),
        entityOptions: { moneyStrategy: new FilsStrategy() },
        paymentOptions: { paymentMethodHandlers: [] },
        ...(privateMySql && { orderOptions: { process: [privateOrderGuard, v.defaultOrderProcess] } }),
        ...(withScheduler && { schedulerOptions: { runTasksInWorkerOnly: true } }),
        customFields: {
            Product: [
                { name: 'wooId', type: 'int', unique: true },
                { name: 'imageUrl', type: 'text' },
                { name: 'categories', type: 'text' },
                { name: 'regularFils', type: 'int' },
                { name: 'listedInStock', type: 'boolean' },
            ],
        },
        plugins: [
            AssetServerPlugin.init({
                route: 'assets',
                assetUploadDir: path.resolve('data/assets'),
            }),
            v.DefaultJobQueuePlugin.init({ useDatabaseForBuffer: true }),
            v.DefaultSearchPlugin.init({}),
            ...(withScheduler ? [v.DefaultSchedulerPlugin.init()] : []),
        ],
    };
}

async function assertProductTable({ host, port, username, password, database }) {
    const mysql = require('mysql2/promise');
    const connection = await mysql.createConnection({ host, port, user: username, password, database });
    try {
        const [rows] = await connection.query(`
            SELECT 1 FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product' AND TABLE_TYPE = 'BASE TABLE'
            LIMIT 1
        `);
        if (rows.length === 0) throw Error('Migration verification failed: missing required base table: product');
    } finally {
        await connection.end();
    }
}

async function run(mode, env) {
    const config = createConfig(env, mode);
    if (mode === 'migrate') {
        const { MySqlBaseline1798822470238 } = require('./migrations/1798822470238-MySqlBaseline');
        const { MySqlScheduler1798822470239 } = require('./migrations/1798822470239-MySqlScheduler');
        config.dbConnectionOptions.migrations = [MySqlBaseline1798822470238, MySqlScheduler1798822470239];
        config.dbConnectionOptions.logging = false;
        // Vendure's default logger reports applied migrations before it checks for drift.
        process.env.VENDURE_RUNNING_IN_CLI = 'true';
        let drift;
        const applied = await v.runMigrations(config, {
            onDiagnostic(diagnostic) {
                if (diagnostic.code === 'schema-out-of-sync') drift = diagnostic;
                else console.warn(diagnostic.lines.join('\n'));
            },
        });
        if (drift) throw Error(drift.lines.join('\n'));
        await assertProductTable(config.dbConnectionOptions);
        if (applied.length === 0) console.log('No pending migrations');
        for (const name of applied) console.log(`Successfully ran migration: ${name}`);
        return;
    }
    if (mode === 'server') return v.bootstrap(config);
    const worker = await v.bootstrapWorker(config);
    if (mode === 'worker') return worker.startJobQueue();
    const { app } = worker;
    try {
        if (mode === 'init' || mode === 'seed') return await seedKuwait(app);
        const channel = await app.get(v.ChannelService).getDefaultChannel();
        if (channel.defaultCurrencyCode !== 'KWD')
            throw Error('Seed Kuwait first');
        const db = app.get(v.TransactionalConnection).rawConnection;
        await require('./catalog').load(app, channel, db);
    } finally {
        await app.close();
    }
}

if (require.main === module) {
    if (process.env[PRIVATE_SERVICE_FLAG] === undefined && fs.existsSync('.env')) process.loadEnvFile();
    run(process.argv[2] || 'server', process.env).catch((error) => {
        console.error(error);
        process.exit(1);
    });
}

module.exports = { createConfig };
