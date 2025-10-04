// netlify/functions/menu.js
import fetch from 'node-fetch';
import * as cheerio from 'cheerio';

const STORES = {
  'st-cloud': { label: 'St Cloud', base: 'https://waabigwan.com/kiosk-saint-cloud/category/' },
  'mahnomen': { label: 'Mahnomen', base: 'https://waabigwan.com/kiosk/category/' },
  'moorhead': { label: 'Moorhead', base: 'https://waabigwan.com/kiosk-moorhead/category/' },
};

const SLUGS = {
  'flower': 'flower',
  'pre-rolls': 'prerolls',
  'carts': 'carts',
  'edibles': 'edibles',
};

function parseTHC(text=''){
  const m = String(text).match(/(\d{1,2}(?:\.\d+)?)\s*%/);
  return m ? parseFloat(m[1]) : null;
}
function normalizePrice(text=''){
  const m = String(text).replace(',', '').match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
  return m ? `$${parseFloat(m[1]).toFixed(2)}` : '';
}

async function fetchCategoryPage(url){
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (waabigwan-picker v3)' }});
  if (!res.ok) throw new Error(`Fetch failed ${res.status}`);
  return await res.text();
}

function extractItems(html, categoryName, storeLabel){
  const $ = cheerio.load(html);
  const items = [];
  $('article, .product, .card, li, div').each((_, el) => {
    const name = $(el).find('h3,h2,.title,.product-title').first().text().trim();
    const desc = $(el).find('p,.description,.product-description').first().text().trim();
    const priceText = $(el).text();
    const price = normalizePrice(priceText);
    if (name && price) {
      const thc = parseTHC($(el).text());
      items.push({ name, desc, price, form: categoryName, thc, store: storeLabel });
    }
  });
  const uniq = new Map();
  for (const it of items) {
    const key = `${it.name}|${it.form}|${it.price}`.toLowerCase();
    if (!uniq.has(key)) uniq.set(key, it);
  }
  return Array.from(uniq.values());
}

export async function handler(event){
  try{
    const { store='st-cloud', category='flower' } = event.queryStringParameters || {};
    const s = STORES[store];
    const slug = SLUGS[category] || 'flower';
    if (!s) return { statusCode: 400, body: JSON.stringify({ error: 'Unknown store' }) };

    const url = `${s.base}${slug}/`;
    const html = await fetchCategoryPage(url);
    const items = extractItems(html, category, s.label);

    if (!items.length) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify([{ name: 'No items found', desc: 'This category may be empty at the moment.', price: '', form: category, store: s.label }])
      };
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=600'
      },
      body: JSON.stringify(items)
    };
  }catch(err){
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
}
