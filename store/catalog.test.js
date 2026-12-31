const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fils, normalize } = require('./catalog');
const prices = { currency_code: 'KWD', currency_minor_unit: 1, price: '320' };
test('WooCommerce precision is not always three', () => {
    assert.equal(fils(prices), 32000);
    assert.equal(fils({ ...prices, currency_minor_unit: 3, price: '1' }), 1);
    assert.equal(
        fils({ ...prices, currency_minor_unit: 2, price: '125' }),
        1250,
    );
});
test('reject invalid amounts and currencies', () => {
    for (const change of [
        { price: '' },
        { price: '-1' },
        { currency_code: 'USD' },
        { currency_minor_unit: 4 },
    ]) {
        assert.throws(() => fils({ ...prices, ...change }));
    }
});
test('keep source identity, filter categories exactly, do not imply variant availability', () => {
    const item = normalize({
        id: 42,
        name: 'A &#38; B',
        prices,
        description: '',
        images: [],
        categories: [{ slug: 'women' }],
        type: 'variable',
        is_in_stock: true,
        is_purchasable: true,
    });
    assert.equal(item.name, 'A & B');
    assert.equal(item.customFields.wooId, 42);
    assert.equal(item.customFields.categories.includes('|men|'), false);
    assert.equal(item.customFields.listedInStock, false);
});
