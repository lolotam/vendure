const $ = (selector) => document.querySelector(selector);
const query = `query Catalog($options: ProductListOptions!) {
  products(options:$options) {
    totalItems items { name description customFields { imageUrl regularFils listedInStock }
      variants { priceWithTax currencyCode } }
  }
}`;
let english = false,
    tag = '',
    offset = 0,
    request = 0,
    timeout;
const label = (ar, en) => (english ? en : ar);
const kd = (value) => `${(value / 1000).toFixed(3)} KD`;
function text(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    node.dir = 'auto';
    return node;
}
function product(item, detail = false) {
    const { imageUrl, regularFils, listedInStock } = item.customFields;
    const box = document.createElement(detail ? 'div' : 'button');
    const img = new Image();
    img.loading = 'lazy';
    img.alt = '';
    img.onerror = () => {
        img.onerror = null;
        img.src = '/images/amber.svg';
    };
    img.src = imageUrl || '/images/amber.svg';
    box.append(img, text('h3', item.name));
    const variant = item.variants[0];
    if (variant?.currencyCode === 'KWD' && variant.priceWithTax > 0) {
        box.append(text('b', kd(variant.priceWithTax)));
        if (regularFils > variant.priceWithTax)
            box.append('  ', text('del', kd(regularFils)));
    }
    if (!listedInStock)
        box.append(text('p', label('غير متاح حالياً', 'Currently unavailable')));
    if (detail) box.append(text('p', item.description));
    else
        box.onclick = () => {
            $('#detail').replaceChildren(product(item, true));
            $('dialog').showModal();
        };
    return box;
}
async function load(reset = true) {
    const id = ++request;
    if (reset) {
        offset = 0;
        $('#list').replaceChildren();
    }
    $('#status').textContent = label('جار التحميل…', 'Loading…');
    $('#more').hidden = true;
    const filter = {};
    if (tag) filter.categories = { contains: `|${tag}|` };
    const name = $('#search').value.trim();
    if (name) filter.name = { contains: name };
    const options = { take: 24, skip: offset, sort: { wooId: 'DESC' }, filter };
    try {
        const response = await fetch('/shop-api', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, variables: { options } }),
        });
        const result = await response.json();
        if (id !== request) return;
        if (result.errors) throw Error('Catalog query failed');
        const { items, totalItems } = result.data.products;
        $('#list').append(...items.map((item) => product(item)));
        offset += items.length;
        $('#status').textContent = `${totalItems} ${label('منتج', 'products')}`;
        $('#more').hidden = offset >= totalItems;
    } catch {
        if (id !== request) return;
        $('#status').textContent = label(
            'تعذر التحميل. حاول مجدداً.',
            'Could not load products. Try again.',
        );
        $('#more').hidden = false;
    }
}
$('#language').onclick = () => {
    english = !english;
    document.documentElement.lang = english ? 'en' : 'ar';
    document.documentElement.dir = english ? 'ltr' : 'rtl';
    $('#language').textContent = label('English', 'العربية');
    $('#search').placeholder = label(
        'ابحث عن عطر أو ماركة',
        'Search perfumes or brands',
    );
    for (const element of document.querySelectorAll('[data-en]')) {
        element.dataset.ar ??= element.textContent;
        element.textContent = label(element.dataset.ar, element.dataset.en);
    }
    load();
};
for (const button of document.querySelectorAll('nav button'))
    button.onclick = () => {
        $('nav [aria-pressed=true]').setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        tag = button.dataset.tag;
        load();
    };
$('#search').oninput = () => {
    clearTimeout(timeout);
    timeout = setTimeout(load, 300);
};
$('#more').onclick = () => load(false);
$('#close').onclick = () => $('dialog').close();
load();
