const assert = require('node:assert/strict');
const { normalize } = require('./catalog');
const query = `query Audit($skip:Int!) {
  products(options:{skip:$skip,take:100,sort:{wooId:ASC}}) {
    totalItems items { customFields { wooId imageUrl } variants { currencyCode priceWithTax } }
  }
}`;
async function verify(rows, fetchProducts = fetch) {
    const expected = new Map(rows.map((row) => [row.id, row]));
    for (let skip = 0; skip < rows.length; skip += 100) {
        const response = await fetchProducts('http://127.0.0.1:3000/shop-api', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, variables: { skip } }),
        });
        const result = await response.json();
        assert.ifError(result.errors?.[0]);
        const { totalItems, items } = result.data.products;
        assert.equal(totalItems, rows.length);
        for (const { customFields, variants } of items) {
            const source = expected.get(customFields.wooId);
            assert.ok(
                source,
                `Duplicate or unexpected ID ${customFields.wooId}`,
            );
            assert.equal(
                customFields.imageUrl,
                normalize(source).customFields.imageUrl,
                `Image URL mismatch for ${source.id}`,
            );
            assert.equal(variants.length, 1);
            assert.equal(variants[0].currencyCode, 'KWD');
            assert.equal(
                BigInt(variants[0].priceWithTax) *
                    10n ** BigInt(source.prices.currency_minor_unit),
                BigInt(source.prices.price) * 1000n,
                `Price mismatch for ${source.id}`,
            );
            expected.delete(source.id);
        }
    }
    assert.equal(expected.size, 0);
}

if (require.main === module) {
    const rows = require('./data/woo.json');
    verify(rows).then(() => {
        console.log(
            `Verified ${rows.length} IDs, primary image URLs and KWD prices via Shop API`,
        );
    }).catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
}

module.exports = { verify };
