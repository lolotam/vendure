const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verify } = require('./verify');

const approvedUrl = 'https://xsellpoint.com/wp-content/uploads/fixture.jpg';
const rejectedUrl = 'https://example.test/fixture.jpg';

function audit(images, imageUrl, priceWithTax = 1250) {
    const source = {
        id: 7001,
        name: 'Synthetic Kuwait listing',
        description: '',
        categories: [],
        images,
        prices: { currency_code: 'KWD', currency_minor_unit: 2, price: '125' },
    };
    return verify([source], async () => ({
        json: async () => ({
            data: {
                products: {
                    totalItems: 1,
                    items: [{
                        customFields: { wooId: source.id, imageUrl },
                        variants: [{ currencyCode: 'KWD', priceWithTax }],
                    }],
                },
            },
        }),
    }));
}

test('verifies a blank image URL when the source has no images', async () => {
    await audit([], '');
});

test('verifies a blank image URL when the source primary image URL is rejected', async () => {
    await audit([{ src: rejectedUrl }, { src: approvedUrl }], '');
});

test('verifies an approved primary image URL unchanged', async () => {
    await audit([{ src: approvedUrl }], approvedUrl);
});

test('rejects a different approved image URL', async () => {
    await assert.rejects(
        audit([{ src: approvedUrl }], approvedUrl.replace('fixture.jpg', 'wrong.jpg')),
        /Image URL mismatch for 7001/,
    );
});

test('rejects a price mismatch even when the image URL matches', async () => {
    await assert.rejects(audit([], '', 1251), /Price mismatch for 7001/);
});
