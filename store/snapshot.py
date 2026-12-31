"""Read public WooCommerce data only. Keep the last complete snapshot on failure."""
import json, time, urllib.request
from pathlib import Path

folder = Path(__file__).parent / 'data'
folder.mkdir(exist_ok=True)
items = {}
page = 1
while True:
    url = f'https://xsellpoint.com/wp-json/wc/store/v1/products?per_page=100&orderby=id&order=asc&page={page}'
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=45) as response:
                rows = json.load(response)
                total = int(response.headers['X-WP-Total'])
            break
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)
    if not rows or any(row['id'] in items for row in rows):
        raise ValueError('Catalog changed during pagination; retry')
    items.update((row['id'], row) for row in rows)
    print(len(items), total, flush=True)
    if len(items) >= total:
        break
    page += 1
    time.sleep(.5)
if len(items) != total:
    raise ValueError('Incomplete catalog')
tmp = folder / 'woo.tmp'
tmp.write_text(json.dumps(list(items.values()), ensure_ascii=False))
tmp.replace(folder / 'woo.json')
