const fs = require('node:fs');
const { decode } = require('he');
function fils(prices, key = 'price') {
    const { currency_code, currency_minor_unit: digits } = prices;
    if (
        currency_code !== 'KWD' ||
        !Number.isInteger(digits) ||
        digits < 0 ||
        digits > 3 ||
        !/^\d+$/.test(prices[key])
    ) {
        throw Error('Invalid KWD price');
    }
    const value = Number(prices[key]) * 10 ** (3 - digits);
    if (!Number.isSafeInteger(value) || value > 2147483647)
        throw Error('Price out of range');
    return value;
}
function normalize(row) {
    const name = decode(row.name).replace(/\s+/g, ' ').trim();
    const price = fils(row.prices);
    const image = row.images[0]?.src || '';
    const categories = row.categories.map((c) => c.slug);
    if (row.on_sale) categories.push('offers');
    return {
        name,
        price,
        sku: row.sku || `woo-${row.id}`,
        slug: `woo-${row.id}`,
        description: decode(row.description.replace(/<[^>]*>/g, ' '))
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;'),
        customFields: {
            wooId: row.id,
            categories: `|${categories.join('|')}|`,
            imageUrl: image.startsWith(
                'https://xsellpoint.com/wp-content/uploads/',
            )
                ? image
                : '',
            regularFils: row.prices.regular_price
                ? fils(row.prices, 'regular_price')
                : price,
            listedInStock:
                row.is_in_stock &&
                row.is_purchasable &&
                price > 0 &&
                row.type === 'simple',
        },
    };
}
async function load(app, channel, db) {
    const v = require('@vendure/core');
    const products = JSON.parse(fs.readFileSync('data/woo.json', 'utf8')).map(
        normalize,
    );
    const importer = app.get(v.FastImporterService);
    await importer.initialize(channel);
    const tax = await db
        .getRepository(v.TaxCategory)
        .findOneByOrFail({ name: 'Standard' });
    const existing = new Map(
        (
            await db.getRepository(v.Product).find({ relations: ['variants'] })
        ).map((p) => [p.customFields.wooId, p]),
    );
    let added = 0;
    for (const {
        name,
        price,
        sku,
        slug,
        description,
        customFields,
    } of products) {
        const previous = existing.get(customFields.wooId);
        if (previous?.variants.length) continue;
        const translation = { languageCode: 'en', name };
        const productId =
            previous?.id ??
            (await importer.createProduct({
                customFields,
                translations: [{ ...translation, slug, description }],
            }));
        // Public availability is not an inventory count. Keep Vendure stock at zero until reconciliation.
        await importer.createProductVariant({
            productId,
            sku,
            price,
            taxCategoryId: tax.id,
            trackInventory: 'TRUE',
            stockOnHand: 0,
            translations: [translation],
        });
        if (++added % 500 === 0) console.log({ added });
    }
    console.log({ added, total: products.length });
}
module.exports = { fils, normalize, load };
