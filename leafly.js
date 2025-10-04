// netlify/functions/leafly.js
import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import pLimit from 'p-limit';

const limit = pLimit(3);

async function scrapeLeaflyOne(name){
  const q = encodeURIComponent(name + ' strain Leafly');
  const url = `https://www.google.com/search?q=${q}`;
  try{
    const res = await fetch(url, {headers:{'user-agent':'Mozilla/5.0 (demo)'}});
    const html = await res.text();
    const m = html.match(/https?:\/\/(?:www\.)?leafly\.com[^"']+/i);
    if(!m) return { name, text: '' };
    const leaf = m[0].split('&')[0];
    const r2 = await fetch(leaf, {headers:{'user-agent':'Mozilla/5.0 (demo)'}});
    const h2 = await r2.text();
    const $ = cheerio.load(h2);
    const text = $('main').text().trim().slice(0, 1200);
    const thcMatch = text.match(/THC\s*(\d{1,2}(?:\.\d+)?)%/i);
    const thc = thcMatch ? parseFloat(thcMatch[1]) : undefined;
    return { name, text, thc };
  }catch(e){
    return { name, text: '' };
  }
}

export async function handler(event){
  if(event.httpMethod !== 'POST'){
    return { statusCode: 405, body: 'Method not allowed' };
  }
  try{
    const {names=[]} = JSON.parse(event.body||'{}');
    const tasks = names.slice(0, 25).map(n=> limit(()=>scrapeLeaflyOne(n)));
    const out = await Promise.all(tasks);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600, s-maxage=3600' },
      body: JSON.stringify(out)
    };
  }catch(e){
    return { statusCode: 500, body: JSON.stringify({error:e.message}) };
  }
}
