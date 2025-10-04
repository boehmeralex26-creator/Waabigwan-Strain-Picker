function readInt(id, fallback){
  const el = document.getElementById(id);
  return el ? parseInt(el.value, 10) : fallback;
}
function setText(id, text){
  const el = document.getElementById(id);
  if(el) el.textContent = text;
}
function getMultiSelectValues(id){
  const el = document.getElementById(id);
  if(!el) return [];
  return Array.from(el.selectedOptions).map(o=>o.value.toLowerCase());
}
function savePrefsFromUI(){
  // Store raw slider values
  ['w_potency','w_value','w_profile','w_fresh','w_pop'].forEach(id=>{
    localStorage.setItem(id, String(readInt(id, 0)));
  });
  // Store selected flavors/effects
  localStorage.setItem('flavors', JSON.stringify(getMultiSelectValues('flavors')));
  localStorage.setItem('effects', JSON.stringify(getMultiSelectValues('effects')));
  updateWeightsUI();
  alert('Saved ✔');
}
function resetPrefs(){
  ['w_potency','w_value','w_profile','w_fresh','w_pop','flavors','effects'].forEach(k=> localStorage.removeItem(k));
  hydrateControls();
  updateWeightsUI();
}
function hydrateControls(){
  const defaults = { w_potency:35, w_value:20, w_profile:25, w_fresh:10, w_pop:10 };
  Object.entries(defaults).forEach(([id,val])=>{
    const el = document.getElementById(id);
    if(el){
      el.value = localStorage.getItem(id) || String(val);
    }
    const valEl = document.getElementById(id+'_val');
    if(valEl){
      valEl.textContent = (localStorage.getItem(id) || String(val)) + '%';
    }
  });
  // restore multi-selects
  const flavors = JSON.parse(localStorage.getItem('flavors')||'[]');
  const effects = JSON.parse(localStorage.getItem('effects')||'[]');
  ;['flavors','effects'].forEach(id=>{
    const sel = document.getElementById(id);
    if(sel){
      const saved = id==='flavors' ? flavors : effects;
      Array.from(sel.options).forEach(o=>{ o.selected = saved.includes(o.value.toLowerCase()); });
    }
  });
  updateWeightsUI();
}
function getWeightsNormalized(){
  const raw = {
    potency: readInt('w_potency', 35),
    value:   readInt('w_value', 20),
    profile: readInt('w_profile', 25),
    fresh:   readInt('w_fresh', 10),
    pop:     readInt('w_pop', 10),
  };
  const sum = Math.max(1, raw.potency + raw.value + raw.profile + raw.fresh + raw.pop);
  const norm = {
    potency: raw.potency / sum,
    value: raw.value / sum,
    profile: raw.profile / sum,
    fresh: raw.fresh / sum,
    pop: raw.pop / sum
  };
  return { raw, norm, sum };
}
function updateWeightsUI(){
  const { raw, norm } = getWeightsNormalized();
  setText('w_potency_val', raw.potency+'%');
  setText('w_value_val', raw.value+'%');
  setText('w_profile_val', raw.profile+'%');
  setText('w_fresh_val', raw.fresh+'%');
  setText('w_pop_val', raw.pop+'%');
  setText('weights_total', (raw.potency + raw.value + raw.profile + raw.fresh + raw.pop) + '%');
  setText('weights_effective',
    `THC ${(norm.potency*100).toFixed(0)}% • Value ${(norm.value*100).toFixed(0)}% • `+
    `Profile ${(norm.profile*100).toFixed(0)}% • Fresh ${(norm.fresh*100).toFixed(0)}% • Pop ${(norm.pop*100).toFixed(0)}%`
  );
}
['w_potency','w_value','w_profile','w_fresh','w_pop'].forEach(id=>{
  document.addEventListener('input', (e)=>{
    if(e.target && e.target.id === id){
      document.getElementById(id+'_val').textContent = e.target.value + '%';
      updateWeightsUI();
    }
  });
});

function clamp01(x){ return Math.max(0, Math.min(1, x)); }

function getPrefs(){
  const { norm } = getWeightsNormalized();
  const flavors = JSON.parse(localStorage.getItem('flavors')||'[]');
  const effects = JSON.parse(localStorage.getItem('effects')||'[]');
  return { norm, flavors, effects };
}

function scoreItem(item, prefs){
  const w = prefs.norm;
  const thc = typeof item.thc === 'number' ? item.thc : (parseFloat(item.thc)||0);
  const potency = clamp01(thc / 35);

  const price = typeof item.price === 'number' ? item.price : (parseFloat((item.price||'').replace(/[^0-9.]/g,''))||0);
  const value = price>0 ? clamp01(1 - (price/60)) : 0.5;

  const freshness = /today|fresh|new|harvest|batch|\b2025\b/i.test(item.desc||'') ? 1 : 0.5;

  const text = ((item.desc||'') + ' ' + (item.leafly_text||'')).toLowerCase();

  // Profile: combine flavors + effects matches
  let hits = 0, denom = 0;
  prefs.flavors.forEach(k=>{ denom++; if(text.includes(k)) hits++; });
  prefs.effects.forEach(k=>{ denom++; if(text.includes(k)) hits++; });
  const profile = denom ? clamp01(hits / denom) : 0.5; // neutral if no prefs chosen

  const pop = clamp01(((item.aliases||[]).length + (text.split(/,|\./).length/20)) / 3);

  const total = (potency*w.potency) + (value*w.value) + (profile*w.profile) + (freshness*w.fresh) + (pop*w.pop);
  return {total, breakdown:{potency, value, profile, freshness, pop}};
}

async function enrichWithLeafly(items){
  try{
    const names = items.map(i=>i.name).filter(Boolean);
    const res = await fetch('/api/leafly', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({names})
    });
    if(!res.ok) return items;
    const data = await res.json();
    const map = new Map(data.map(d=>[d.name.toLowerCase(), d]));
    return items.map(i=>{
      const m = map.get((i.name||'').toLowerCase());
      if(m){
        i.leafly_text = m.text||'';
        i.thc = i.thc || m.thc || i.thc;
      }
      return i;
    });
  }catch(e){ return items; }
}

async function fetchMenu(store, category){
  const res = await fetch(`/api/menu?store=${encodeURIComponent(store)}&category=${encodeURIComponent(category)}`);
  if(!res.ok) throw new Error('Failed to fetch '+category);
  return await res.json();
}

async function loadAndRank(){
  const store = document.getElementById('store').value;
  const categories = getMultiSelectValues('categories');
  const status = document.getElementById('status');
  const list = document.getElementById('list');
  list.innerHTML = '';
  status.textContent = 'Loading menus…';

  try{
    // Fetch all chosen categories and merge
    const results = [];
    for(const cat of categories){
      const arr = await fetchMenu(store, cat);
      arr.forEach(x=> x.form = cat); // ensure consistent label
      results.push(...arr);
    }

    // Enrich & score
    let items = await enrichWithLeafly(results);
    const prefs = getPrefs();
    items = items.map(i=>{
      const s = scoreItem(i, prefs);
      i.__score = s.total;
      i.__bd = s.breakdown;
      return i;
    }).sort((a,b)=> b.__score - a.__score);

    status.textContent = `${items.length} items • ${categories.join(', ')}`;
    list.innerHTML = items.map(i=>{
      const bd = i.__bd || {};
      return `
        <article class="item">
          <header>
            <div><h4>${i.name||'Unnamed'} <span class="badge">${(i.form||'').toUpperCase()}</span></h4></div>
            <div class="price">${i.price||''}</div>
          </header>
          <p class="small">
            ${i.thc ? `THC: ${i.thc}% • `: ''}
            ${i.weight||i.size||''}
            ${i.brand? ' • '+i.brand: ''}
            ${i.store? ' • '+i.store: ''}
          </p>
          <p>${i.desc||''}</p>
          ${i.leafly_text ? `<details><summary>Leafly notes</summary><p>${i.leafly_text}</p></details>`:''}
          <p class="small">Score ${(i.__score*100).toFixed(0)}/100 · Potency ${(bd.potency*100|0)} · Value ${(bd.value*100|0)} · Profile ${(bd.profile*100|0)}</p>
        </article>
      `;
    }).join('');
  }catch(err){
    status.textContent = 'Error loading menus. Try Refresh.';
  }
}

document.getElementById('load').addEventListener('click', loadAndRank);
document.getElementById('refresh').addEventListener('click', async()=>{
  try{ await fetch('/api/revalidate'); }catch(e){}
  await loadAndRank();
});

document.getElementById('savePrefs').addEventListener('click', savePrefsFromUI);
document.getElementById('resetPrefs').addEventListener('click', resetPrefs);
['w_potency','w_value','w_profile','w_fresh','w_pop'].forEach(id=>{
  document.addEventListener('input', (e)=>{
    if(e.target && e.target.id === id){
      document.getElementById(id+'_val').textContent = e.target.value + '%';
      updateWeightsUI();
    }
  });
});
hydrateControls();
