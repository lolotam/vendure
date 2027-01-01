require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const v = require('@vendure/core');
const { AssetServerPlugin } = require('@vendure/asset-server-plugin');
const express = require('express');
if (fs.existsSync('.env')) process.loadEnvFile();
const { resolveDatabase, connectionOptions } = require('./database');
const env = process.env;
const mode = process.argv[2] || 'server';
if (!['server', 'worker', 'import', 'init'].includes(mode))
    throw Error('Unknown command');
const database = resolveDatabase(env, mode);
if (!env.ADMIN_PASSWORD || !env.COOKIE_SECRET)
    throw Error('Missing store secrets');
class FilsStrategy extends v.DefaultMoneyStrategy {
    precision = 3;
}
const config = {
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
async function run() {
    if (mode === 'worker')
        return (await v.bootstrapWorker(config)).startJobQueue();
    if (mode === 'server') return v.bootstrap(config);
    if (!['init', 'import'].includes(mode)) throw Error('Unknown command');
    const { app } = await v.bootstrapWorker(config);
    try {
        const channels = app.get(v.ChannelService);
        const ctx = v.RequestContext.empty();
        const channel = await channels.getDefaultChannel(ctx);
        const db = app.get(v.TransactionalConnection).rawConnection;
        if (mode === 'init') {
            if (await db.getRepository(v.Country).count())
                throw Error('Only initialize a fresh database');
            await app.get(v.Populator).populateInitialData({
                defaultLanguage: 'en',
                countries: [{ code: 'KW', name: 'Kuwait', zone: 'Kuwait' }],
                defaultZone: 'Kuwait',
                taxRates: [{ name: 'Standard', percentage: 0 }],
                paymentMethods: [],
                shippingMethods: [],
                roles: [],
                collections: [],
            });
            await channels.update(ctx, {
                id: channel.id,
                defaultCurrencyCode: 'KWD',
                availableCurrencyCodes: ['KWD'],
            });
            const updated = await db
                .getRepository(v.Channel)
                .findOneOrFail({
                    where: { id: channel.id },
                    relations: ['defaultTaxZone', 'defaultShippingZone'],
                });
            if (
                updated.defaultCurrencyCode !== 'KWD' ||
                !updated.defaultTaxZone ||
                !updated.defaultShippingZone
            )
                throw Error('Check channel setup');
        } else {
            if (channel.defaultCurrencyCode !== 'KWD')
                throw Error('Initialize Kuwait first');
            await require('./catalog').load(app, channel, db);
        }
    } finally {
        await app.close();
    }
}
run().catch((error) => {
    console.error(error);
    process.exit(1);
});
