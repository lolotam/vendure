'use strict';

const v = require('@vendure/core');

async function seedKuwait(app) {
    const connection = app.get(v.TransactionalConnection);
    const channels = app.get(v.ChannelService);
    return connection.withTransaction(async (ctx) => {
        const channel = await channels.getDefaultChannel(ctx);
        const channelCount = await connection.getRepository(ctx, v.Channel).count();
        if (channelCount !== 1 || channel.defaultTaxZone || channel.defaultShippingZone)
            throw Error('Only seed a fresh database');
        for (const entity of [
            v.Region,
            v.Zone,
            v.TaxCategory,
            v.TaxRate,
            v.Product,
            v.Customer,
            v.Order,
            v.PaymentMethod,
            v.ShippingMethod,
        ]) {
            if (await connection.getRepository(ctx, entity).count())
                throw Error('Only seed a fresh database');
        }

        const country = await app.get(v.CountryService).create(ctx, {
            code: 'KW',
            enabled: true,
            translations: [{ languageCode: 'en', name: 'Kuwait' }],
        });
        const zone = await app.get(v.ZoneService).create(ctx, {
            name: 'Kuwait',
            memberIds: [country.id],
        });
        const category = await app.get(v.TaxCategoryService).create(ctx, { name: 'Standard' });
        await app.get(v.TaxRateService).create(ctx, {
            name: 'Standard Kuwait',
            enabled: true,
            value: 0,
            categoryId: category.id,
            zoneId: zone.id,
        });
        const updated = await channels.update(ctx, {
            id: channel.id,
            defaultTaxZoneId: zone.id,
            defaultShippingZoneId: zone.id,
            defaultCurrencyCode: 'KWD',
            availableCurrencyCodes: ['KWD'],
        });
        if (
            updated.defaultCurrencyCode !== 'KWD' ||
            updated.defaultTaxZone?.id !== zone.id ||
            updated.defaultShippingZone?.id !== zone.id
        )
            throw Error('Could not configure the Kuwait channel');
    });
}

module.exports = { seedKuwait };
