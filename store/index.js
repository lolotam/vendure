require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const v = require('@vendure/core');
const { AssetServerPlugin } = require('@vendure/asset-server-plugin');
const express = require('express');
const { resolveDatabase, connectionOptions } = require('./database');
const { seedKuwait } = require('./seed');

class FilsStrategy extends v.DefaultMoneyStrategy {
    precision = 3;
}

function createConfig(env, mode) {
    const database = resolveDatabase(env, mode);
    if (!env.ADMIN_PASSWORD || !env.COOKIE_SECRET)
        throw Error('Missing store secrets');
    return {
        apiOptions: {
            hostname: database.type === 'sqlite' ? '127.0.0.1' : '0.0.0.0',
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
        ],
    };
}

async function run(mode, env) {
    const config = createConfig(env, mode);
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
    if (fs.existsSync('.env')) process.loadEnvFile();
    run(process.argv[2] || 'server', process.env).catch((error) => {
        console.error(error);
        process.exit(1);
    });
}

module.exports = { createConfig };
