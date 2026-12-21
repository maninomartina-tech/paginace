// Tienda Juana Love — frontend
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let MONEY = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const money = n => { const v = Math.round((Number(n) || 0) * 100) / 100; return MONEY.format(v).replace(/[.,]00(?=\D*$)/, ''); };
let STORE = { settings: {}, categories: [], regions: {} };
let PRODUCTS = [], RAW_PRODUCTS = [], BASE_SETTINGS = {};
let REGION = null; // 'ar' (Argentina, pesos) o 'eu' (Europa, euros)
const T = (ar, eu) => (REGION === 'ar' ? ar : eu);
let cart = JSON.parse(localStorage.getItem('jl_cart') || '[]');

async function api(url, opts) {
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Error');
  return data;
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- Carrito ----------
// Cada cambio del carrito avisa a la página abierta (por ejemplo, la prenda) para que muestre lo mismo
function saveCart() { localStorage.setItem('jl_cart', JSON.stringify(cart)); renderCart(); if (typeof window.onCartChange === 'function') window.onCartChange(); }
// Stock de una talla (o del producto si no tiene tallas). null = sin límite
const stockFor = (p, variant) => { const v = p.variants.find(x => x.name === variant); return p.variants.length ? (v ? v.stock : 0) : p.stock; };
// Por encargo: el producto se puede encargar y lo pedido supera el stock
const isMto = (p, stock, qty = 1) => !!p.made_to_order && stock != null && qty > stock;
const mtoText = d => T(`Por encargo · se teje para vos${d ? ', lista en ' + d + ' + envío' : ''}`, `Por encargo · se teje para ti${d ? ', lista en ' + d + ' + envío' : ''}`);
const vLabel = v => (v && v.color && v.size ? 'Color / talla' : v && v.color ? 'Color' : 'Talla');
// Características elegidas (ej: Hilo: Algodón) → texto comparable para no mezclar líneas del carrito
const optKey = o => Object.entries(o || {}).sort().map(([k, v]) => k + '=' + v).join('|');
// Detalle de una línea: talla, características y medidas
function itemDetails(i) {
  return `${i.variant ? `<div class="var">${esc(i.measures ? (i.variant.includes(' / ') ? 'Color / talla' : 'Talla') : (i.vlabel || 'Talla'))}: ${esc(i.variant)}</div>` : ''}`
    + (Array.isArray(i.options) ? i.options.map(x => [x.name, x.value]) : Object.entries(i.options || {})).map(([k, v]) => `<div class="var">${esc(k)}: ${esc(v)}</div>`).join('')
    + (i.measures ? `<div class="var measures">${mText(i.measures) ? `${T('Tus medidas', 'Tus medidas')}: ${esc(mText(i.measures))}` : ''}${i.measures.whatsapp ? `${mText(i.measures) ? '<br>' : ''}<b>${T('Medidas por WhatsApp', 'Medidas por WhatsApp')}</b>` : ''}${i.measures.note ? `<br><i>“${esc(i.measures.note)}”</i>` : ''}</div>` : '');
}
const UNITS = { Altura: 'cm', Peso: 'kg' };
function mText(m) {
  return [...(m.values || []).filter(x => x.value).map(x => `${x.name} ${x.value} ${x.unit || UNITS[x.name] || 'cm'}`), m.fit ? 'Calce ' + m.fit.toLowerCase() : ''].filter(Boolean).join(' · ');
}
function addToCart(p, variant, qty = 1, extra = {}) {
  if (extra.custom) { // a medida: siempre es una línea aparte, se teje para ella
    const c = (p.colors || []).find(c => c.name === extra.color);
    cart.push({ product_id: p.id, slug: p.slug, name: p.name, price: p.price, image: (c && c.image) || p.images[0] || '', variant: [extra.color, 'A medida'].filter(Boolean).join(' / '), color: extra.color || '', vlabel: 'Talla', options: extra.options || {}, custom: true, measures: extra.measures, qty, max: 20, stock: null, mto: true, mto_days: p.mto_days || '', key: 'm' + Date.now() });
    track('add', { pid: p.id }); adEvent('AddToCart', p, qty);
    saveCart(); openCart(); return;
  }
  if (p.variants.length && !variant) return toast(T('Elegí una talla', 'Elige una talla'));
  const vobj = p.variants.find(x => x.name === variant);
  const stock = stockFor(p, variant);
  const max = p.made_to_order || stock == null ? 20 : stock;
  const ok = optKey(extra.options);
  const ex = cart.find(i => i.product_id === p.id && i.variant === (variant || '') && !i.custom && optKey(i.options) === ok);
  const current = ex ? ex.qty : 0;
  if (current + qty > max) return toast('No queda más stock de esa talla');
  const color = vobj && vobj.color ? (p.colors || []).find(c => c.name === vobj.color) : null;
  const image = (color && color.image) || p.images[0] || '';
  if (ex) Object.assign(ex, { qty: current + qty, max, stock, mto: !!p.made_to_order, mto_days: p.mto_days || '' }, extra.measures ? { measures: extra.measures } : {});
  else cart.push({ product_id: p.id, slug: p.slug, name: p.name, price: p.price, image, variant: variant || '', vlabel: vLabel(vobj), options: extra.options || {}, ...(extra.measures ? { measures: extra.measures } : {}), qty, max, stock, mto: !!p.made_to_order, mto_days: p.mto_days || '' });
  track('add', { pid: p.id }); adEvent('AddToCart', p, qty);
  saveCart(); openCart();
}
const itemMto = i => !!i.custom || (i.mto && i.stock != null && i.qty > i.stock);
const cartSubtotal = () => cart.reduce((a, i) => a + i.price * i.qty, 0);
// 2x1 (misma cuenta que el servidor): por promo, unidades de mayor a menor precio; se regala cada segunda
function promoLines() {
  const g = {};
  for (const i of cart) {
    if (i.gift) continue;
    const p = PRODUCTS.find(p => p.id === i.product_id), pr = p && p.promo;
    if (!pr || pr.type !== '2x1') continue;
    const x = g[pr.id] = g[pr.id] || { name: pr.name, prices: [] };
    for (let k = 0; k < i.qty; k++) x.prices.push(i.price);
  }
  return Object.values(g).map(x => ({ name: x.name, amount: Math.round(x.prices.sort((a, b) => b - a).filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0) * 100) / 100 })).filter(x => x.amount > 0);
}
const promoDiscount = () => promoLines().reduce((a, l) => a + l.amount, 0);
const promoRows = () => promoLines().map(l => `<div class="row" style="color:var(--oliva)"><span>Promo ${esc(l.name)}</span><span>−${money(l.amount)}</span></div>`).join('');
// Subtotal de lo que se envía, ya con el 2x1 (las gift cards son digitales: no suman para el envío gratis)
const physicalSubtotal = () => cart.filter(i => !i.gift).reduce((a, i) => a + i.price * i.qty, 0) - promoDiscount();
const cartDigital = () => cart.length > 0 && cart.every(i => i.gift);
const giftThumb = (amount, cls = '') => `<div class="gc-mini ${cls}" aria-hidden="true"><span>Juana Love</span><b>${money(amount)}</b></div>`;

function renderCart() {
  const count = cart.reduce((a, i) => a + i.qty, 0);
  $('#cartCount').textContent = count; $('#cartCountSm').textContent = count;
  const s = STORE.settings;
  if (!cart.length) {
    $('#cartItems').innerHTML = `<div class="empty">Tu carrito está vacío.</div>`;
    $('#cartFoot').innerHTML = `<a href="#/tienda" class="btn block" onclick="closeCart()">Ver la tienda</a>`;
    return;
  }
  $('#cartItems').innerHTML = cart.map((i, idx) => `
    <div class="citem">
      ${i.gift ? `<a href="#/gift-card" onclick="closeCart()">${giftThumb(i.price)}</a>` : `<a href="#/producto/${esc(i.slug)}" onclick="closeCart()"><img src="${esc(i.image)}" alt=""></a>`}
      <div><div>${esc(i.name)}</div>${itemDetails(i)}${i.gift && i.gift.to ? `<div class="var">Para: ${esc(i.gift.to)}</div>` : ''}${i.gift ? `<div class="var">${T('Digital · te la mandamos por email o WhatsApp', 'Digital · te la enviamos por email o WhatsApp')}</div>` : ''}${itemMto(i) ? `<div class="var mto-note">${esc(mtoText(i.mto_days))}</div>` : ''}
        ${i.gift ? '' : `<div class="qty"><button onclick="chQty(${idx},-1)" aria-label="Restar">−</button><span>${i.qty}</span><button onclick="chQty(${idx},1)" aria-label="Sumar">+</button></div>`}</div>
      <div class="right"><span class="price">${money(i.price * i.qty)}</span><button class="remove" onclick="chQty(${idx},-999)">Quitar</button></div>
    </div>`).join('');
  const sub = cartSubtotal(), phys = physicalSubtotal(), free = Number(s.free_shipping_from || 0);
  const missing = cartDigital() ? '' : free && phys < free ? `<p class="muted" style="margin-bottom:10px">Te faltan ${money(free - phys)} para el envío gratis.</p>` : free ? `<p style="margin-bottom:10px;color:var(--oliva)">${T('¡Tenés envío gratis!', '¡Tienes envío gratis!')}</p>` : '';
  $('#cartFoot').innerHTML = `${missing}
    ${cartDigital() ? '' : `<div class="row"><span>Envío</span><span class="muted">Se calcula en el checkout</span></div>`}
    ${promoRows()}
    <div class="row total"><span>Subtotal</span><span class="price">${money(sub - promoDiscount())}</span></div>
    ${(() => { const n = cart.filter(i => !i.gift && (PRODUCTS.find(p => p.id === i.product_id) || {}).promo?.type === '2x1').reduce((a, i) => a + i.qty, 0); return n % 2 === 1 ? `<p class="muted" style="margin:-4px 0 12px;font-size:13px">${T('Sumá otra prenda de la promo 2x1 y la más barata te sale gratis.', 'Añade otra prenda de la promo 2x1 y la más barata te sale gratis.')}</p>` : ''; })()}
    <a href="#/checkout" class="btn block" onclick="closeCart()">Finalizar compra</a>`;
}
window.chQty = (idx, d) => {
  const i = cart[idx]; if (!i) return;
  i.qty += d;
  if (i.qty > (i.max ?? 20)) { i.qty = i.max; toast('No hay más stock'); }
  if (i.qty <= 0) cart.splice(idx, 1);
  saveCart();
  if (location.hash.startsWith('#/checkout')) route();
};
function openCart() { $('#drawer').classList.add('show'); $('#overlay').classList.add('show'); }
window.closeCart = function () { $('#drawer').classList.remove('show'); $('#mobileNav').classList.remove('show'); $('#overlay').classList.remove('show'); $('#menuBtn').setAttribute('aria-expanded', 'false'); };
$('#cartBtn').onclick = openCart;
$('#closeCart').onclick = closeCart;
$('#overlay').onclick = closeCart;
$('#menuBtn').onclick = () => { $('#mobileNav').classList.add('show'); $('#overlay').classList.add('show'); $('#menuBtn').setAttribute('aria-expanded', 'true'); };
// Buscador: se abre debajo del encabezado
const closeSearch = () => { $('#searchBar').classList.remove('show'); if (typeof headerClear === 'function') headerClear(); };
$('#searchBtn').onclick = () => { const b = $('#searchBar'); b.classList.toggle('show'); headerClear(); if (b.classList.contains('show')) setTimeout(() => $('#searchInput').focus(), 50); };
$('#searchClose').onclick = closeSearch;
$('#searchBar').onsubmit = e => { e.preventDefault(); const q = $('#searchInput').value.trim(); closeSearch(); location.hash = '#/tienda' + (q ? '?q=' + encodeURIComponent(q) : ''); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCart(); closeSearch(); document.querySelector('.lightbox')?.remove(); } });

// ---------- Componentes ----------
function priceHtml(p) {
  if (p.compare_price && p.compare_price > p.price) {
    const off = Math.round((1 - p.price / p.compare_price) * 100);
    return `<span class="price">${money(p.price)}<s>${money(p.compare_price)}</s><span class="off">[-${off}%]</span></span>`;
  }
  return `<span class="price">${money(p.price)}</span>`;
}
function card(p) {
  const out = !p.available;
  const sale = p.compare_price && p.compare_price > p.price;
  const encargo = !out && p.made_to_order && (p.variants.length ? p.variants.every(v => v.stock === 0) : p.stock === 0);
  const cols = (p.colors || []).filter(c => c.name);
  const quick = out ? '' : cols.length ? `<div class="quick"><span>${cols.length} colores · ver opciones</span></div>` : (p.variants.length
    ? `<div class="quick">${p.variants.map(v => `<button ${v.stock === 0 && !p.made_to_order ? 'disabled' : ''} onclick="event.preventDefault();quickAdd(${p.id},'${esc(v.name).replace(/'/g, "\\'")}')">${esc(v.name)}</button>`).join('')}</div>`
    : `<div class="quick"><button onclick="event.preventDefault();quickAdd(${p.id})">Añadir rápido</button></div>`);
  return `<a class="card" href="#/producto/${esc(p.slug)}">
    <div class="card-img">
      ${out ? '<span class="badge out">Sin stock</span>' : encargo ? '<span class="badge mto">Por encargo</span>' : p.promo && p.promo.type === '2x1' ? '<span class="badge promo">2x1</span>' : p.promo ? `<span class="badge promo">-${p.promo.pct}%</span>` : sale ? '<span class="badge">Sale</span>' : ''}
      <img src="${esc(p.images[0] || '/img/logo.png')}" alt="${esc(p.name)}" loading="lazy">
      ${p.images[1] ? `<img class="alt" src="${esc(p.images[1])}" alt="" loading="lazy">` : ''}
      ${quick}
    </div>
    <div class="card-info"><span class="name">${esc(p.name)}${cols.length ? `<span class="dots">${cols.map(c => `<i style="background:${esc(c.hex || '#D9C7B0')}" title="${esc(c.name)}"></i>`).join('')}</span>` : ''}</span>${priceHtml(p)}</div>
  </a>`;
}
window.quickAdd = (id, variant) => {
  const p = PRODUCTS.find(x => x.id === id);
  if (p) addToCart(p, variant || '', 1);
};

// ---------- Páginas ----------
function home() {
  const s = STORE.settings;
  const featured = PRODUCTS.slice().sort((a, b) => b.id - a.id).slice(0, 8);
  const imgs = PRODUCTS.flatMap(p => p.images).filter(Boolean);
  const cats = STORE.categories.filter(c => PRODUCTS.some(p => p.category_slug === c.slug)).slice(0, 2);
  let banners = [];
  try { banners = JSON.parse(s.banners || '[]').filter(b => b.image); } catch {}
  if (!banners.length && imgs[0]) banners = [{ image: imgs[0], l1: 'Juana Love', l2: 'Macramé', l3: 'Colección' }];
  app.innerHTML = `
    <section class="panels">${banners.map((b, i) => `
      <div class="panel">
        <img src="${esc(b.image)}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>
        <div class="plabels"><span>${esc(b.l1)}</span><span>${esc(b.l2)}</span><span>${esc(b.l3)}</span></div>
        <a href="#/tienda" class="btn light panel-cta">Ver colección</a>
      </div>`).join('')}
    </section>
    <div class="section-head"><h2>New In</h2><a href="#/tienda/new-in">Ver todo</a></div>
    <section class="grid">${featured.map(card).join('') || '<div class="empty">Pronto verás productos aquí.</div>'}</section>
    ${cats.length === 2 ? `<section class="split" style="margin-top:40px">${cats.map(c => {
      const p = PRODUCTS.find(p => p.category_slug === c.slug);
      return `<a href="#/tienda/${esc(c.slug)}"><img src="${esc(p.images[0])}" alt="" loading="lazy"><span>${esc(c.name)}</span></a>`;
    }).join('')}</section>` : ''}
    <section class="manifesto care-teaser"><p>${T('Cuidá', 'Cuida')} tu prenda, <em>hecha a mano</em></p>
      <span class="care-sub">${T('Es de algodón y está tejida nudo a nudo: con unos cuidados simples te acompaña por mucho más tiempo.', 'Es de algodón y está tejida nudo a nudo: con unos cuidados sencillos te acompañará mucho más tiempo.')}</span>
      <a class="btn" href="#/cuidados">${T('Ver cómo cuidarla', 'Ver cómo cuidarla')}</a></section>
    <section class="perks">
      <div><b>${T('Envíos a todo el país', 'Envíos a toda España')}</b>${Number(s.free_shipping_from) ? `Gratis desde ${money(s.free_shipping_from)}` : esc(s.shipping_days)}</div>
      <div><b>Paga como prefieras</b>${(STORE.payments || []).map(m => PAY_LABEL[m]).join(' · ')}</div>
      <div><b>Hecho a mano</b>Piezas únicas, tejidas nudo a nudo</div>
    </section>`;
  headerClear();
  introAnim(s.intro_style || 'luz');
}

function introAnim(style) {
  let seen = false;
  try { seen = sessionStorage.getItem('jl_intro') === '1'; } catch {}
  if (!seen && style === 'ninguna' && !document.querySelector('.lintro')) { const f = document.querySelector('.panel img'); f && f.classList.add('reveal'); try { sessionStorage.setItem('jl_intro', '1'); } catch {} } // sin entrada: la foto aparece con un zoom suave
  if (seen || style === 'ninguna' || matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('.sand, .wintro')) return;
  ({ arena: sandIntro, tejido: weaveIntro, palabras: wordsIntro }[style] || lightIntro)();
}

// ---------- Intro de luz: la página aparece desde un destello blanco, con un brillo que cruza la foto ----------
function lightIntro() {
  try { sessionStorage.setItem('jl_intro', '1'); } catch {}
  const el = document.createElement('div'); el.className = 'lintro wait'; el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  const play = () => {
    el.classList.remove('wait');
    const panel = document.querySelector('.panel'), img = panel && panel.querySelector('img');
    if (img) { img.classList.remove('glow'); void img.offsetWidth; img.classList.add('glow'); }
    if (panel) { const sw = document.createElement('div'); sw.className = 'lsweep'; panel.appendChild(sw); setTimeout(() => sw.remove(), 3200); }
    setTimeout(() => el.remove(), 2200);
  };
  // La primera vez se elige el país: la luz se enciende cuando se cierra esa ventana
  requestAnimationFrame(() => {
    if (!document.querySelector('.regionpick')) return play();
    const mo = new MutationObserver(() => { if (!document.querySelector('.regionpick')) { mo.disconnect(); play(); } });
    mo.observe(document.body, { childList: true });
  });
  addEventListener('hashchange', () => el.remove(), { once: true });
}

// ---------- Intro de palabras: fondo chocolate, "Tejemos" fijo y las palabras pasan como un carrusel.
// Al deslizar avanzan las palabras; cuando terminan (o con un clic), el telón sube y aparece la primera foto.
function wordsIntro() {
  const words = ['nudo a nudo', 'a mano', 'hilos naturales', 'colores tierra', 'piezas únicas', 'historias', T('para vos', 'para ti')];
  const el = document.createElement('div');
  el.className = 'wintro'; el.setAttribute('role', 'button'); el.setAttribute('aria-label', T('Tocá para entrar', 'Toca para entrar'));
  el.innerHTML = `<div class="wi-row"><span class="wi-lead">Tejemos</span><span class="wi-win"><span class="wi-list">${words.map(w => `<span>${esc(w)}</span>`).join('')}</span></span></div>
    <div class="wi-foot"><span class="wi-brand">Juana Love<i>macrame</i></span><span class="wi-hint">${T('Deslizá', 'Desliza')} <b>↓</b></span></div>
    <div class="wi-bar"><i></i></div>`;
  document.body.appendChild(el);
  const root = document.documentElement; root.style.overflow = 'hidden';
  const list = el.querySelector('.wi-list'), items = [...list.children], bar = el.querySelector('.wi-bar i');
  let idx = 0, steps = 0, last = 0, done = false;
  const show = () => {
    const h = items[0].offsetHeight;
    list.style.transform = `translateY(${-idx * h}px)`;
    items.forEach((w, i) => w.className = i === idx ? 'on' : Math.abs(i - idx) === 1 ? 'near' : '');
    bar.style.transform = `scaleX(${Math.min(1, steps / (words.length - 1))})`;
  };
  const next = user => {
    if (done || document.querySelector('.regionpick')) return;
    if (user) { const t = performance.now(); if (t - last < 230) return; last = t; steps++; }
    if (idx >= words.length - 1) { if (user) return lift(); idx = -1; } // en automático vuelve a empezar
    idx++; show();
    if (user && steps >= words.length - 1) setTimeout(lift, 650);
  };
  const auto = setInterval(() => next(false), 1700);
  let ty = null;
  const onWheel = e => { if (Math.abs(e.deltaY) > 4) next(true); };
  const onTouchStart = e => { ty = e.touches[0].clientY; };
  const onTouchMove = e => { if (ty != null && Math.abs(e.touches[0].clientY - ty) > 30) { ty = e.touches[0].clientY; next(true); } };
  const onKey = e => { if (['ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) lift(); };
  const cleanup = () => {
    clearInterval(auto);
    removeEventListener('wheel', onWheel); removeEventListener('touchstart', onTouchStart); removeEventListener('touchmove', onTouchMove); removeEventListener('keydown', onKey);
  };
  function lift() {
    if (done || document.querySelector('.regionpick')) return;
    done = true; cleanup();
    try { sessionStorage.setItem('jl_intro', '1'); } catch {}
    el.classList.add('out');
    const first = document.querySelector('.panel img'); first && first.classList.add('reveal');
    setTimeout(() => { el.remove(); root.style.overflow = ''; }, 1300);
  }
  addEventListener('wheel', onWheel, { passive: true });
  addEventListener('touchstart', onTouchStart, { passive: true });
  addEventListener('touchmove', onTouchMove, { passive: true });
  addEventListener('keydown', onKey);
  el.addEventListener('click', lift);
  addEventListener('hashchange', () => { if (!done) { done = true; cleanup(); el.remove(); root.style.overflow = ''; } }, { once: true });
  requestAnimationFrame(() => { el.classList.add('in'); show(); });
  document.fonts && document.fonts.ready.then(show);
}

// ---------- Intro de tejido: una red de macramé se teje nudo a nudo; al deslizar, se desteje y los hilos caen ----------
function weaveIntro() {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas');
  cv.className = 'sand'; cv.width = W * dpr; cv.height = H * dpr;
  cv.setAttribute('aria-label', 'Desliza para entrar');
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
  const root = document.documentElement; root.style.overflow = 'hidden';

  // Red en rombos: nudos en filas alternadas, cada nudo baja con dos hilos (izquierda y derecha)
  const S = W > 900 ? 62 : 44, V = S * 0.92;
  const cols = Math.ceil(W / S) + 2, rows = Math.ceil(H / V) + 2;
  const knots = [], cords = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c - 1) * S + (r % 2 ? S / 2 : 0) + (Math.random() - .5) * 3, y = (r - 1) * V + (Math.random() - .5) * 3;
    knots.push({ x, y, r, born: r * 0.075 + c * 0.006 + Math.random() * 0.05 });
  }
  const K = (r, c) => (r >= 0 && r < rows && c >= 0 && c < cols) ? knots[r * cols + c] : null;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) {
    const a = K(r, c);
    const left = K(r + 1, r % 2 ? c : c - 1), right = K(r + 1, r % 2 ? c + 1 : c);
    for (const b of [left, right]) if (b) cords.push({ a, b, born: a.born, len: Math.hypot(b.x - a.x, b.y - a.y) });
  }
  const tag = { x: W / 2, y: H * 0.47, w: Math.min(W * 0.42, 340), h: Math.min(W * 0.42, 340) * 0.42 };
  const BG = [233, 220, 200];
  const t0 = performance.now();
  let phase = 'weave', fallStart = 0, netCache = null;
  const maxBorn = Math.max(...knots.map(k => k.born));

  // Textura de hilo retorcido: rayas diagonales claras y oscuras
  const pc = document.createElement('canvas'); pc.width = pc.height = 6;
  { const q = pc.getContext('2d'); q.fillStyle = '#D8BE97'; q.fillRect(0, 0, 6, 6);
    q.strokeStyle = 'rgba(140,98,60,.55)'; q.lineWidth = 1.6; q.beginPath(); q.moveTo(-1, 7); q.lineTo(7, -1); q.stroke();
    q.strokeStyle = 'rgba(255,248,235,.6)'; q.lineWidth = .8; q.beginPath(); q.moveTo(-1, 4); q.lineTo(4, -1); q.moveTo(2, 7); q.lineTo(7, 2); q.stroke(); }
  const cordPat = ctx.createPattern(pc, 'repeat');
  function cordPath(list, get) {
    ctx.beginPath();
    for (const cd of list) { const [ax, ay, bx, by] = get(cd); if (ax == null) continue; ctx.moveTo(ax, ay); ctx.lineTo(bx, by); }
  }
  function strokeCords(list, get) {
    ctx.lineCap = 'round';
    cordPath(list, (cd) => { const p = get(cd); return p[0] == null ? p : [p[0] + 1.5, p[1] + 2.5, p[2] + 1.5, p[3] + 2.5]; });
    ctx.strokeStyle = 'rgba(60,38,24,.28)'; ctx.lineWidth = 5; ctx.stroke();      // sombra
    cordPath(list, get);
    ctx.strokeStyle = cordPat; ctx.lineWidth = 4.5; ctx.stroke();                                      // hilo con torsión
  }
  // El nudo se dibuja una vez en un sprite y después se copia (mucho más rápido)
  const KS = 24, ks = document.createElement('canvas'); ks.width = ks.height = KS * dpr;
  { const k = ks.getContext('2d'); k.scale(dpr, dpr); k.translate(KS / 2, KS / 2);
    k.fillStyle = 'rgba(60,38,24,.3)'; k.beginPath(); k.ellipse(1.5, 3, 7.5, 6, 0, 0, 7); k.fill();
    k.fillStyle = '#CFB089'; k.beginPath(); k.ellipse(-3, 0, 4.6, 5.4, -.5, 0, 7); k.ellipse(3, 0, 4.6, 5.4, .5, 0, 7); k.fill();
    k.strokeStyle = 'rgba(110,74,44,.55)'; k.lineWidth = 1; k.stroke();
    k.fillStyle = 'rgba(255,248,235,.5)'; k.beginPath(); k.ellipse(-3.5, -2, 1.6, 1.1, -.5, 0, 7); k.ellipse(2.5, -2, 1.6, 1.1, .5, 0, 7); k.fill(); }
  function drawKnot(x, y, sc = 1, rot = 0) {
    if (!rot && sc === 1) { ctx.drawImage(ks, x - KS / 2, y - KS / 2, KS, KS); return; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc); ctx.drawImage(ks, -KS / 2, -KS / 2, KS, KS); ctx.restore();
  }
  function drawTag(x, y, rot, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(rot);
    // cordón del que cuelga
    ctx.strokeStyle = '#D8BE97'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-tag.w * .18, -tag.h / 2); ctx.lineTo(0, -tag.h / 2 - 34); ctx.lineTo(tag.w * .18, -tag.h / 2); ctx.stroke();
    drawKnot(0, -tag.h / 2 - 34, 1.1);
    ctx.fillStyle = 'rgba(43,32,25,.25)'; ctx.fillRect(-tag.w / 2 + 4, -tag.h / 2 + 6, tag.w, tag.h);
    ctx.fillStyle = '#5B3A29'; ctx.fillRect(-tag.w / 2, -tag.h / 2, tag.w, tag.h);
    ctx.strokeStyle = 'rgba(244,238,229,.35)'; ctx.setLineDash([4, 4]); ctx.strokeRect(-tag.w / 2 + 7, -tag.h / 2 + 7, tag.w - 14, tag.h - 14); ctx.setLineDash([]);
    ctx.fillStyle = '#F4EEE5'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `500 ${tag.h * .42}px "Cormorant Garamond", Georgia, serif`; ctx.fillText('Juana Love', 0, -tag.h * .06);
    ctx.fillStyle = '#E7DACA'; ctx.font = `${tag.h * .27}px Allura, cursive`; ctx.fillText('macrame', tag.w * .16, tag.h * .25);
    ctx.restore();
  }

  // Estado de caída de cada hilo y nudo
  const fallCord = cd => {
    if (!cd.f) { const mx = (cd.a.x + cd.b.x) / 2, my = (cd.a.y + cd.b.y) / 2; cd.f = { mx, my, ang: Math.atan2(cd.b.y - cd.a.y, cd.b.x - cd.a.x), d: (1 - cd.a.r / rows) * .7 + Math.random() * .35, vx: (Math.random() - .5) * 80, w: (Math.random() - .5) * 6 }; }
    return cd.f;
  };
  const fallKnot = k => { if (!k.f) k.f = { d: (1 - k.r / rows) * .7 + Math.random() * .3, vx: (Math.random() - .5) * 60, w: (Math.random() - .5) * 8 }; return k.f; };
  const G = H * 2.6;

  function frame(now) {
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    if (phase === 'weave') {
      if (netCache) ctx.drawImage(netCache, 0, 0, W, H);
      else {
      ctx.fillStyle = `rgb(${BG})`; ctx.fillRect(0, 0, W, H);
      strokeCords(cords, cd => { const p = Math.min(1, Math.max(0, (t - cd.born) / .35)); return p <= 0 ? [null] : [cd.a.x, cd.a.y, cd.a.x + (cd.b.x - cd.a.x) * p, cd.a.y + (cd.b.y - cd.a.y) * p]; });
      for (const k of knots) { const p = Math.min(1, Math.max(0, (t - k.born - .05) / .25)); if (p > 0) drawKnot(k.x, k.y, p < 1 ? .4 + p * .8 - Math.max(0, p - .8) : 1); }
      if (t > maxBorn + .5) { netCache = document.createElement('canvas'); netCache.width = cv.width; netCache.height = cv.height; netCache.getContext('2d').drawImage(cv, 0, 0); }
      }
      const tp = Math.min(1, Math.max(0, (t - 1.1) / .6));
      if (tp > 0) drawTag(tag.x, tag.y - (1 - tp) * 30, Math.sin(t * 1.6) * .025, tp);
      if (t > 2) {
        ctx.fillStyle = `rgba(91,58,41,${.55 + Math.sin(t * 3) * .25})`; ctx.font = '500 12px "DM Sans", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('DESLIZA PARA DESCUBRIR ↓', W / 2, H - 34);
      }
      requestAnimationFrame(frame);
      return;
    }
    // Destejido
    const s = (now - fallStart) / 1000;
    const bgA = Math.max(0, 1 - s / .55);
    if (bgA > 0) { ctx.fillStyle = `rgba(${BG},${bgA})`; ctx.fillRect(0, 0, W, H); }
    const rel = s - .45; // la red queda un instante sobre la foto y después se desata
    let alive = 0;
    strokeCords(cords, cd => {
      const f = fallCord(cd), tt = rel - f.d;
      if (tt <= 0) { alive++; return [cd.a.x, cd.a.y, cd.b.x, cd.b.y]; }
      const my = f.my + .5 * G * tt * tt, mx = f.mx + f.vx * tt;
      if (my - cd.len > H) return [null];
      alive++;
      const ang = f.ang + f.w * tt, hx = Math.cos(ang) * cd.len / 2, hy = Math.sin(ang) * cd.len / 2;
      return [mx - hx, my - hy, mx + hx, my + hy];
    });
    for (const k of knots) {
      const f = fallKnot(k), tt = rel - f.d;
      const y = tt > 0 ? k.y + .5 * G * tt * tt : k.y;
      if (y > H + 20) continue;
      alive++; drawKnot(tt > 0 ? k.x + f.vx * tt : k.x, y, 1, tt > 0 ? f.w * tt : 0);
    }
    const tt = s - .25;
    const ty = tag.y + (tt > 0 ? .5 * G * tt * tt : 0);
    if (ty - tag.h < H) { alive++; drawTag(tag.x, ty, tt > 0 ? tt * .9 : 0, 1); }
    if (alive) requestAnimationFrame(frame);
    else { cv.remove(); root.style.overflow = ''; }
  }
  requestAnimationFrame(frame);
  const fonts = document.fonts ? Promise.all([document.fonts.load('500 40px "Cormorant Garamond"'), document.fonts.load('40px Allura')]) : Promise.resolve();
  fonts.catch(() => {});

  const go = () => {
    if (document.querySelector(".regionpick")) return; // primero se elige la región
    if (phase !== 'weave') return;
    phase = 'fall'; fallStart = performance.now();
    ['wheel', 'touchmove', 'keydown', 'click'].forEach(ev => removeEventListener(ev, go));
    try { sessionStorage.setItem('jl_intro', '1'); } catch {}
    const first = document.querySelector('.panel img'); first && first.classList.add('reveal');
  };
  ['wheel', 'touchmove', 'keydown', 'click'].forEach(ev => addEventListener(ev, go, { passive: true }));
  addEventListener('hashchange', () => { if (phase === 'weave') { phase = 'x'; cv.remove(); root.style.overflow = ''; } }, { once: true });
}

// ---------- Intro de arena: la pantalla arranca cubierta de arena; al deslizar, la arena cae y aparece la primera foto ----------
function sandIntro() {
  const W = innerWidth, H = innerHeight;
  const cv = document.createElement('canvas');
  cv.className = 'sand'; cv.width = W; cv.height = H;
  cv.setAttribute('aria-label', 'Desliza para entrar');
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  const root = document.documentElement;
  root.style.overflow = 'hidden';

  // Textura: base arena + ondas de viento + granos
  const tex = document.createElement('canvas'); tex.width = W; tex.height = H;
  const t = tex.getContext('2d');
  const img = t.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const ripple = Math.sin(y * 0.055 + Math.sin(x * 0.006) * 4 + Math.sin(x * 0.0015) * 6) * 7;
    const shade = (y / H) * -10;
    const n = Math.random(), grain = (n - 0.5) * 26 + (n > 0.985 ? -38 : 0) + (n < 0.01 ? 30 : 0);
    const v = ripple + shade + grain;
    d[i] = 226 + v; d[i + 1] = 204 + v * 0.95; d[i + 2] = 170 + v * 0.85; d[i + 3] = 255;
  }
  t.putImageData(img, 0, 0);
  // Logo marcado en la arena (sombra arriba, luz abajo), cuando cargan las fuentes de la marca
  const drawLogo = () => {
    const big = Math.min(W * 0.13, 150);
    t.textAlign = 'center'; t.textBaseline = 'middle';
    const engrave = (txt, font, x, y) => {
      t.font = font;
      t.fillStyle = 'rgba(255,245,228,.55)'; t.fillText(txt, x, y + 2);
      t.fillStyle = 'rgba(120,84,52,.55)'; t.fillText(txt, x, y);
    };
    engrave('Juana Love', `500 ${big}px "Cormorant Garamond", Georgia, serif`, W / 2, H * 0.46);
    engrave('macrame', `${big * 0.55}px Allura, cursive`, W / 2 + big * 1.4, H * 0.46 + big * 0.62);
    t.font = '500 12px "DM Sans", sans-serif'; t.fillStyle = 'rgba(91,58,41,.75)';
    t.fillText('DESLIZA PARA DESCUBRIR', W / 2, H - 46);
  };
  ctx.drawImage(tex, 0, 0);
  const fontsReady = document.fonts ? Promise.all([document.fonts.load('500 40px "Cormorant Garamond"'), document.fonts.load('40px Allura'), document.fonts.load('500 12px "DM Sans"')]) : Promise.resolve();
  Promise.race([fontsReady, new Promise(r => setTimeout(r, 1500))]).catch(() => {}).then(() => { drawLogo(); if (waiting) ctx.drawImage(tex, 0, 0); });
  // pulso suave del texto de ayuda mientras espera
  let waiting = true, t0 = performance.now();
  (function idle(now) {
    if (!waiting) return;
    ctx.drawImage(tex, 0, H - 80, W, 80, 0, H - 80, W, 80);
    const k = (Math.sin((now - t0) / 380) + 1) / 2;
    ctx.fillStyle = `rgba(226,204,170,${0.55 * k})`; ctx.fillRect(0, H - 60, W, 30);
    ctx.fillStyle = 'rgba(91,58,41,.8)'; ctx.font = '14px "DM Sans", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('↓', W / 2, H - 22 + k * 4);
    requestAnimationFrame(idle);
  })(t0);

  const fall = () => {
    if (document.querySelector(".regionpick")) return;
    if (!waiting) return;
    waiting = false;
    ['wheel', 'touchmove', 'keydown', 'click'].forEach(ev => removeEventListener(ev, fall));
    try { sessionStorage.setItem('jl_intro', '1'); } catch {}
    const B = W > 900 ? 6 : 5, cols = Math.ceil(W / B), rows = Math.ceil(H / B);
    const g = H * 3.2;
    const n = cols * rows;
    const x0 = new Float32Array(n), y0 = new Float32Array(n), del = new Float32Array(n), vx = new Float32Array(n), vy0 = new Float32Array(n);
    let k = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
      x0[k] = c * B; y0[k] = r * B;
      // abajo cae primero, arriba después, con algo de azar: como un médano que se desarma
      del[k] = (1 - r / rows) * 0.55 + Math.random() * 0.35 + Math.abs(c / cols - 0.5) * 0.15;
      vx[k] = (Math.random() - 0.5) * 60; vy0[k] = Math.random() * 80;
    }
    const start = performance.now();
    const first = document.querySelector('.panel img');
    first && first.classList.add('reveal');
    const src = new Uint32Array(t.getImageData(0, 0, W, H).data.buffer);
    const out = ctx.createImageData(W, H), dst = new Uint32Array(out.data.buffer);
    (function frame(now) {
      const s = (now - start) / 1000;
      dst.fill(0);
      let alive = 0;
      for (let i = 0; i < n; i++) {
        const tt = s - del[i];
        let y = y0[i], x = x0[i];
        if (tt > 0) { y = (y + vy0[i] * tt + 0.5 * g * tt * tt) | 0; x = (x + vx[i] * tt) | 0; }
        if (y >= H) continue;
        alive++;
        const sx = x0[i], sy = y0[i];
        const bw = Math.min(B, W - sx, W - x), bh = Math.min(B, H - sy, H - y);
        if (bw <= 0 || x < 0) continue;
        for (let r = 0; r < bh; r++) {
          const so = (sy + r) * W + sx, d0 = (y + r) * W + x;
          for (let c = 0; c < bw; c++) dst[d0 + c] = src[so + c];
        }
      }
      ctx.putImageData(out, 0, 0);
      if (alive) requestAnimationFrame(frame);
      else { cv.remove(); root.style.overflow = ''; }
    })(start);
  };
  ['wheel', 'touchmove', 'keydown', 'click'].forEach(ev => addEventListener(ev, fall, { passive: true }));
  addEventListener('hashchange', () => { if (waiting) { waiting = false; cv.remove(); root.style.overflow = ''; } }, { once: true });
}

function catalog(catSlug) {
  const cat = STORE.categories.find(c => c.slug === catSlug);
  const newIn = catSlug === 'new-in';
  const parent = cat ? (cat.parent_id ? STORE.categories.find(c => c.id === cat.parent_id) : cat) : null;
  const kids = parent ? childCats(parent.id) : [];
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const sort = params.get('orden') || 'destacados';
  const q = (params.get('q') || '').toLowerCase();
  const onlySale = catSlug === 'sale';
  let list = PRODUCTS.filter(p => (!cat || inCat(p, cat)) && (!onlySale || (p.compare_price > p.price) || !!p.promo) && (!q || p.name.toLowerCase().includes(q) || (p.category_name || '').toLowerCase().includes(q)));
  if (newIn) list = list.slice().sort((a, b) => b.id - a.id).slice(0, NEW_IN);
  if (sort === 'menor') list.sort((a, b) => a.price - b.price);
  if (sort === 'mayor') list.sort((a, b) => b.price - a.price);
  if (sort === 'nuevos') list.sort((a, b) => b.id - a.id);
  const title = onlySale ? 'Sale' : newIn ? 'New In' : cat ? cat.name : q ? T(`Resultados para “${q}”`, `Resultados para “${q}”`) : 'Tienda';
  const base = '#/tienda' + (catSlug ? '/' + catSlug : '');
  app.innerHTML = `
    <div class="catalog-top"><div class="crumbs"><a href="#/">Inicio</a> · <a href="#/tienda">Tienda</a>${parent && parent !== cat ? ` · <a href="#/tienda/${esc(parent.slug)}">${esc(parent.name)}</a>` : ''}${cat ? ' · ' + esc(cat.name) : newIn ? ' · New In' : ''}</div>
      <h1>${esc(title)}</h1></div>
    <div class="toolbar">
      <div class="chips">
        ${kids.length ? `<a class="chip ${cat === parent ? 'active' : ''}" href="#/tienda/${esc(parent.slug)}">${T('Toda la colección', 'Toda la colección')}</a>
          ${kids.map(c => `<a class="chip ${c.slug === catSlug ? 'active' : ''}" href="#/tienda/${esc(c.slug)}">${esc(c.name)}</a>`).join('')}`
        : `<a class="chip ${!catSlug ? 'active' : ''}" href="#/tienda">Todo</a>
          ${menuLinks().map(([h, n]) => `<a class="chip ${location.hash.split('?')[0] === h ? 'active' : ''}" href="${esc(h)}">${esc(n)}</a>`).join('')}`}
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="muted">Resultados [${list.length}]</span>
        <input id="search" placeholder="Buscar…" value="${esc(q)}">
        <select id="sort">
          <option value="destacados">Destacados</option><option value="nuevos">Más nuevos</option>
          <option value="menor">Menor precio</option><option value="mayor">Mayor precio</option>
        </select>
      </div>
    </div>
    <section class="grid">${list.map(card).join('')}</section>
    ${list.length ? '' : `<div class="empty">${cat || newIn ? T('Pronto vas a ver piezas acá.', 'Pronto verás piezas aquí.') : 'No encontramos productos.'}</div>`}`;
  const go = () => {
    const p = new URLSearchParams();
    if ($('#sort').value !== 'destacados') p.set('orden', $('#sort').value);
    if ($('#search').value.trim()) p.set('q', $('#search').value.trim());
    location.hash = base + (p.toString() ? '?' + p : '');
  };
  $('#sort').value = sort;
  $('#sort').onchange = go;
  $('#search').onkeydown = e => { if (e.key === 'Enter') go(); };
  if (q) { $('#search').focus(); }
}

async function product(slug) {
  let p = PRODUCTS.find(x => x.slug === slug);
  if (!p) return notFound();
  const s = STORE.settings;
  const disc = Number(s.transfer_discount || 0);
  // Variantes = color × talla. Cada combinación tiene su stock.
  const colors = (p.colors || []).filter(c => c.name && p.variants.some(v => v.color === c.name));
  const sizes = [...new Set(p.variants.map(v => v.size).filter(Boolean))];
  const okStock = v => v && (v.stock !== 0 || p.made_to_order);
  let color = colors.length ? (colors.find(c => p.variants.some(v => v.color === c.name && okStock(v))) || colors[0]).name : '';
  const sizeOk = z => okStock(p.variants.find(v => v.size === z && v.color === color));
  let size = sizes.length === 1 && sizeOk(sizes[0]) ? sizes[0] : '';
  let qty = 1, nudge = false, custom = false;
  const opt = {}; // características elegidas: { Hilo: 'Algodón' }
  (p.options || []).forEach(o => { if (o.values.length === 1) opt[o.name] = o.values[0]; });
  const assist = (p.measure_fields || []).length > 0; // prendas que piden medidas (se cargan al terminar la compra)
  const current = () => (custom ? null : p.variants.length ? p.variants.find(v => v.color === color && v.size === size) : null);
  const missing = () => (colors.length && !color ? 'color' : ((p.options || []).find(o => !opt[o.name]) || {}).name || (!custom && p.variants.length && sizes.length && !size ? 'talla' : ''));
  const needMsg = m => m === 'color' ? T('Elegí un color', 'Elige un color') : m === 'talla' ? T('Elegí una talla', 'Elige una talla') : T('Elegí ', 'Elige ') + m.toLowerCase();
  const related = PRODUCTS.filter(x => x.id !== p.id && x.category_slug === p.category_slug).concat(PRODUCTS.filter(x => x.id !== p.id && x.category_slug !== p.category_slug)).slice(0, 4);
  document.title = p.name + ' — Juana Love Macramé';
  adEvent('ViewContent', p);
  app.innerHTML = `
    <div class="crumbs" style="padding:14px 28px">${'<a href="#/">Inicio</a> · <a href="#/tienda">Tienda</a>'}${p.category_name ? ` · <a href="#/tienda/${esc(p.category_slug)}">${esc(p.category_name)}</a>` : ''} · ${esc(p.name)}</div>
    <div class="pgallery ${p.images.length < 2 ? 'single' : ''}" id="gallery"></div>
    <section class="pmain">
      <div><h1>${esc(p.name)}</h1>${p.category_name ? `<div class="cat">${esc(p.category_name)}</div>` : ''}</div>
      <div class="pinfo">
        ${priceHtml(p)}
        ${p.promo ? `<div class="promo-note"><b>${esc(p.promo.name)}</b> · ${p.promo.type === '2x1' ? T('Llevá 2 prendas de la promo y la más barata te sale gratis.', 'Lleva 2 prendas de la promo y la más barata te sale gratis.') : T(`${p.promo.pct}% de descuento ya aplicado.`, `${p.promo.pct}% de descuento ya aplicado.`)}</div>` : ''}
        ${disc && (STORE.payments || []).includes('transferencia') ? `<div class="transfer">${money(p.price * (1 - disc / 100))} pagando por transferencia (-${disc}%)</div>` : ''}
        <div class="desc">${esc(p.description)}</div>
        <div id="opts"></div>
        <div id="buy"></div>
        <a class="btn ghost block" style="margin-top:8px" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}?text=${encodeURIComponent('¡Hola! Quiero consultar por ' + p.name)}">Consultar por WhatsApp</a>
        <div class="pmeta">
          <details><summary>Envíos</summary><p>${T('Enviamos a todo el país', 'Enviamos a toda España')} (${esc(s.shipping_days)}). ${Number(s.free_shipping_from) ? `Envío gratis en pedidos desde ${money(s.free_shipping_from)}. ` : ''}${esc(s.pickup_address)}.</p></details>
          <details><summary>Medios de pago</summary><p>${(STORE.payments || []).map(m => PAY_LABEL[m]).join(', ')}.</p></details>
          <details><summary>Devoluciones</summary><p>${T('Tenés 10 días para arrepentirte de tu compra.', 'Tienes 14 días para devolver tu pedido.')} <a href="#/devoluciones" style="text-decoration:underline">Ver condiciones</a>.</p></details>
          <details><summary>Cuidados</summary><p>Lavar a mano con agua fría y jabón neutro. Secar a la sombra, en horizontal. No usar secarropas.</p></details>
        </div>
      </div>
    </section>
    ${related.length ? `<div class="section-head"><h2>También te puede gustar</h2><a href="#/tienda">Ver todo</a></div><section class="grid">${related.map(card).join('')}</section>` : ''}`;

  // Galería: la foto del color elegido va primero
  const drawGallery = () => {
    const c = colors.find(c => c.name === color), imgs = p.images.length ? p.images.slice() : ['/img/logo.png'];
    if (c && c.image) { const i = imgs.indexOf(c.image); if (i > 0) imgs.splice(i, 1); if (i !== 0) imgs.unshift(c.image); }
    $('#gallery').className = 'pgallery' + (imgs.length < 2 ? ' single' : '');
    $('#gallery').innerHTML = imgs.map(i => `<img src="${esc(i)}" alt="${esc(p.name)}${color ? ' — ' + esc(color) : ''}">`).join('');
    $('#gallery').querySelectorAll('img').forEach(img => img.onclick = () => {
      const lb = document.createElement('div'); lb.className = 'lightbox'; lb.innerHTML = `<img src="${img.src}" alt="">`;
      lb.onclick = () => lb.remove(); document.body.appendChild(lb);
    });
  };
  // Opciones: colores y tallas
  const drawOpts = () => {
    const m = missing();
    $('#opts').innerHTML = `
      ${colors.length ? `<div class="sizes-label">Color: <b>${esc(color || T('elegí uno', 'elige uno'))}</b></div>
        <div class="swatches ${nudge && m === 'color' ? 'nudge' : ''}">${colors.map(c => {
          const any = p.variants.some(v => v.color === c.name && okStock(v));
          return `<button class="swatch ${c.name === color ? 'active' : ''}" data-c="${esc(c.name)}" ${any ? '' : 'disabled'} title="${esc(c.name)}" aria-label="${esc(c.name)}"><i style="background:${esc(c.hex || '#D9C7B0')}"></i><span>${esc(c.name)}</span></button>`; }).join('')}</div>` : ''}
      ${sizes.length || p.size_chart || p.custom_size ? `<div class="sizes-label"><span>Talla${m === 'talla' ? ` <span class="pick-hint">· ${T('elegí una talla', 'elige una talla')}</span>` : ''}</span>${p.size_chart ? `<button type="button" class="chart-link" id="chartBtn">${T('Tabla de talles', 'Tabla de tallas')}</button>` : ''}</div>
        <div class="sizes ${nudge && m === 'talla' ? 'nudge' : ''}">${sizes.length ? sizes.map(z => {
          const v = p.variants.find(v => v.size === z && v.color === color), ok = okStock(v), enc = v && v.stock === 0 && p.made_to_order;
          return `<button class="size ${!custom && z === size ? 'active' : ''}" data-z="${esc(z)}" ${ok ? '' : 'disabled'} ${enc ? 'title="Por encargo"' : ''}>${esc(z)}${enc ? '<small class="size-mto">encargo</small>' : ''}</button>`; }).join('') : p.custom_size && assist ? `<button class="size ${!custom ? 'active' : ''}" data-z="">${T('Estándar', 'Estándar')}</button>` : ''}${p.custom_size && assist ? `<button class="size size-custom ${custom ? 'active' : ''}" data-custom="1">✎ ${T('A medida', 'A medida')}</button>` : ''}</div>
        ${custom ? `<p class="muted" style="font-size:13px;margin:-6px 0 14px">${T('Se teje a tu medida', 'Se teje a tu medida')}${p.mto_days ? ` (${T('lista en', 'lista en')} ${esc(p.mto_days)} + ${T('envío', 'envío')})` : ''}. ${T('Al terminar la compra te pedimos tus medidas.', 'Al terminar la compra te pedimos tus medidas.')}</p>` : ''}
        ${assist ? `<p class="muted" style="font-size:13px;margin:-4px 0 14px">${T('Al terminar la compra te pedimos tus medidas para confeccionar tu prenda.', 'Al terminar la compra te pedimos tus medidas para confeccionar tu prenda.')}</p>` : ''}` : ''}
      ${(p.options || []).map(o => `<div class="sizes-label">${esc(o.name)}: <b>${esc(opt[o.name] || T('elegí una opción', 'elige una opción'))}</b></div>
        <div class="sizes ${nudge && m === o.name ? 'nudge' : ''}">${o.values.map(v => `<button class="size opt ${opt[o.name] === v ? 'active' : ''}" data-on="${esc(o.name)}" data-ov="${esc(v)}">${esc(v)}</button>`).join('')}</div>`).join('')}`;
    $('#opts').querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      color = b.dataset.c; qty = 1; nudge = false;
      if (size && !sizeOk(size)) size = '';
      if (!size && sizes.length === 1 && sizeOk(sizes[0])) size = sizes[0];
      drawGallery(); drawOpts(); drawBuy();
    });
    $('#opts').querySelectorAll('[data-z]').forEach(b => b.onclick = () => { size = b.dataset.z; custom = false; qty = 1; nudge = false; drawOpts(); drawBuy(); });
    $('#opts').querySelectorAll('[data-custom]').forEach(b => b.onclick = () => { custom = true; qty = 1; nudge = false; drawOpts(); drawBuy(); });
    $('#opts').querySelectorAll('[data-on]').forEach(b => b.onclick = () => { opt[b.dataset.on] = b.dataset.ov; nudge = false; drawOpts(); drawBuy(); });
    if ($('#chartBtn')) $('#chartBtn').onclick = () => sizeChart(p);
  };
  // Compra: si la prenda ya está en el carrito, el contador ES el del carrito
  const drawBuy = () => {
    if (!p.available) { $('#buy').innerHTML = `<button class="btn block" disabled>Sin stock</button>`; return; }
    const m = missing(), v = current(), key = v ? v.name : '';
    const idx = m || custom ? -1 : cart.findIndex(i => i.product_id === p.id && i.variant === key && !i.custom && optKey(i.options) === optKey(opt));
    const st = custom ? null : v ? v.stock : p.stock;
    if (idx >= 0) {
      const it = cart[idx];
      $('#buy').innerHTML = `<div class="incart"><span>✓ ${T('En tu carrito', 'En tu carrito')}${key ? ` <small class="muted">(${esc(key)})</small>` : ''}</span>
          <div class="qty"><button id="cm" aria-label="Restar">−</button><span>${it.qty}</span><button id="cp" aria-label="Sumar">+</button></div></div>
        ${Object.keys(it.options || {}).length ? `<div class="muted" style="font-size:13px;margin:-4px 0 10px">${esc(Object.entries(it.options).map(([k, v]) => k + ': ' + v).join(' · '))}</div>` : ''}
        ${itemMto(it) ? `<div class="mto-box">${esc(mtoText(it.mto_days))}</div>` : ''}
        <button class="btn block" id="goCart">Ver carrito</button>`;
      $('#cm').onclick = () => chQty(idx, -1);
      $('#cp').onclick = () => { if (it.qty >= (it.max ?? 20)) return toast('No hay más stock'); chQty(idx, 1); };
      $('#goCart').onclick = openCart;
      return;
    }
    const mto = !m && !custom && isMto(p, st, qty);
    $('#buy').innerHTML = `<div style="display:flex;gap:10px;align-items:center;margin-bottom:12px">
        <div class="qty"><button id="qm" aria-label="Restar">−</button><span id="qv">${qty}</span><button id="qp" aria-label="Sumar">+</button></div>
        <span class="muted">${!m && !mto && st != null && st <= 3 && st > 0 ? `¡Quedan ${st}!` : ''}</span></div>
      ${mto ? `<div class="mto-box"><b>Por encargo</b>${st > 0 ? T(` Hay ${st} en stock; el resto se teje para vos.`, ` Hay ${st} en stock; el resto se teje para ti.`) : T(' Esta pieza se teje a mano cuando la pedís.', ' Esta pieza se teje a mano cuando la pides.')}${p.mto_days ? ` ${T('Demora', 'Tarda')} aprox. <b>${esc(p.mto_days)}</b> en estar lista y después se envía (${esc(s.shipping_days)}).` : ''}</div>` : ''}
      <button class="btn block" id="addBtn">${m ? needMsg(m) : mto || custom ? 'Encargar' : 'Agregar al carrito'}</button>`;
    const maxQ = () => (m || custom || p.made_to_order || st == null ? 20 : st);
    $('#qm').onclick = () => { qty = Math.max(1, qty - 1); drawBuy(); };
    $('#qp').onclick = () => { if (qty >= maxQ()) return toast(m ? needMsg(m) : 'No hay más stock'); qty++; drawBuy(); };
    $('#addBtn').onclick = () => {
      if (m) { nudge = true; drawOpts(); toast(needMsg(m)); setTimeout(() => { nudge = false; }, 600); return; }
      if (custom) addToCart(p, '', qty, { options: { ...opt }, color, custom: true });
      else addToCart(p, key, qty, { options: { ...opt } });
      qty = 1;
    };
  };
  window.onCartChange = () => { if (document.body.contains($('#buy'))) drawBuy(); };
  drawGallery(); drawOpts(); drawBuy();
}

// ---------- Asistente de talles ----------
// Pide altura, peso y las medidas que importan para ese tipo de prenda, cómo le gusta que le quede,
// y recomienda un talle con la tabla de talles del producto (o que se teja a su medida).
const FIT_NAMES = ['Muy ajustada', 'Ajustada', 'Normal', 'Suelta', 'Muy suelta'];
function sizeAssistant(p, ctx, done) {
  const fields = p.measure_fields || [], body = fields.filter(f => !['altura', 'peso'].includes(f.key));
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('jl_measures') || '{}'); } catch {}
  const vals = {}; fields.forEach(f => { vals[f.key] = saved[f.key] || ''; });
  let fit = saved.fit || 'Normal', note = '', step = 0, custom = ctx.custom;
  const steps = ['base', 'body', 'fit', 'result'];
  if (!ctx.size && ctx.single) ctx.size = ctx.sizes[0] || '';
  const el = document.createElement('div'); el.className = 'sa-wrap';
  el.innerHTML = `<div class="sa-back" data-x></div><aside class="sa" role="dialog" aria-label="${T('Tus medidas', 'Tus medidas')}">
    <div class="sa-top"><button class="sa-prev" aria-label="Volver">←</button><div class="sa-bar"><i></i></div><button class="sa-close" data-x aria-label="Cerrar">×</button></div>
    <div class="sa-body"></div><div class="sa-foot"></div></aside>`;
  document.body.appendChild(el); document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => el.classList.add('open'));
  let finished = false;
  const close = () => { el.classList.remove('open'); document.body.style.overflow = ''; setTimeout(() => el.remove(), 300); document.removeEventListener('keydown', esc_); if (!finished && ctx.onCancel) ctx.onCancel(); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  el.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  const keep = () => { try { localStorage.setItem('jl_measures', JSON.stringify({ ...saved, ...Object.fromEntries(Object.entries(vals).filter(([, v]) => v)), fit })); } catch {} };
  const out = (extra = {}) => ({ values: fields.filter(f => vals[f.key]).map(f => ({ name: f.name, value: String(vals[f.key]) })), fit, note: note.trim(), ...extra });
  const finish = r => { finished = true; keep(); close(); done(r); };
  const wa = () => {
    const waTxt = `¡Hola! Quiero pasarles mis medidas para ${p.name}${ctx.color ? ' (' + ctx.color + ')' : ''}.`;
    if (ctx.order || ctx.checkout) return finish({ measures: { values: [], fit: '', note: '', whatsapp: true } });
    if (ctx.size || p.custom_size || !p.variants.length) { finish({ size: ctx.size, custom: !ctx.size && p.custom_size, measures: { values: [], fit: '', note: '', whatsapp: true } }); toast(T('Agregada. Al terminar la compra te pedimos las medidas por WhatsApp.', 'Añadida. Al terminar la compra te pedimos las medidas por WhatsApp.')); }
    else window.open(`https://wa.me/${STORE.settings.whatsapp}?text=${encodeURIComponent(waTxt + ' ¿Me ayudan a elegir el talle?')}`, '_blank', 'noopener');
  };
  const num = (f) => `<label class="sa-f"><span>${esc(f.name)}${f.key === 'altura' || f.key === 'peso' ? '' : ` <small>(${T('opcional', 'opcional')})</small>`}</span>
      <div class="sa-in"><input inputmode="decimal" data-k="${f.key}" value="${esc(vals[f.key])}" placeholder="—"><b>${f.unit}</b></div>
      ${f.help ? `<small class="sa-help">${esc(f.help)}</small>` : ''}</label>`;
  const draw = () => {
    const k = steps[step], body_ = el.querySelector('.sa-body'), foot = el.querySelector('.sa-foot');
    el.querySelector('.sa-bar i').style.width = ((step + 1) / steps.length * 100) + '%';
    el.querySelector('.sa-prev').style.visibility = step ? 'visible' : 'hidden';
    const alt = `<div class="sa-alt"><button class="sa-link" data-wa>${T('Prefiero pasar mis medidas por WhatsApp', 'Prefiero enviar mis medidas por WhatsApp')}</button>${!custom && !ctx.order && !ctx.checkout ? `<button class="sa-link" data-skip>${T('Omitir este paso', 'Omitir este paso')}</button>` : ''}</div>`;
    if (k === 'base') {
      body_.innerHTML = `<p class="sa-kick">${esc(ctx.label || p.name)}</p><h3>${T('Tus medidas', 'Tus medidas')}</h3>
        <p class="sa-sub">${T('Las guardamos con tu compra para confeccionar tu prenda.', 'Las guardamos con tu compra para confeccionar tu prenda.')}</p>
        ${fields.filter(f => f.key === 'altura' || f.key === 'peso').map(num).join('')}${alt}`;
      foot.innerHTML = `<button class="btn block" data-next>${T('Continuar', 'Continuar')}</button>`;
    } else if (k === 'body') {
      body_.innerHTML = `<h3>${T('Tus medidas', 'Tus medidas')}</h3><p class="sa-sub">${custom ? T('Completá al menos una. Medite con un centímetro, sin ajustar.', 'Completa al menos una. Mídete con una cinta, sin apretar.') : T('Medite con un centímetro, sin ajustar. Completá las que puedas.', 'Mídete con una cinta, sin apretar. Completa las que puedas.')}</p>
        ${body.map(num).join('')}${alt}`;
      foot.innerHTML = `<button class="btn block" data-next>${T('Continuar', 'Continuar')}</button>`;
    } else if (k === 'fit') {
      const i = FIT_NAMES.indexOf(fit);
      body_.innerHTML = `<h3>${T('¿Cómo te gusta que te quede?', '¿Cómo te gusta que te quede?')}</h3>
        <div class="sa-fit"><input type="range" min="0" max="4" step="1" value="${i}" id="saFit" aria-label="Calce"><div class="sa-fit-l"><span>Ajustada</span><span>Normal</span><span>Suelta</span></div>
        <p class="sa-fit-v" id="saFitV">${esc(fit)}</p></div>${alt}`;
      foot.innerHTML = `<button class="btn block" data-next>${T('Continuar', 'Continuar')}</button>`;
      el.querySelector('#saFit').oninput = e => { fit = FIT_NAMES[+e.target.value]; el.querySelector('#saFitV').textContent = fit; };
    } else {
      // Final: solo muestra las medidas y avisa que se guardan con la compra
      const rows = fields.filter(f => vals[f.key]).map(f => `<div class="sa-row"><span>${esc(f.name)}</span><b>${esc(vals[f.key])} ${f.unit}</b></div>`).join('');
      body_.innerHTML = `<h3>${T('Tus medidas', 'Tus medidas')}</h3>
        <div class="sa-list">${rows}<div class="sa-row"><span>Calce</span><b>${esc(fit)}</b></div></div>
        <p class="sa-sub" style="margin-top:18px">${ctx.order ? T(`Se guardarán con tu compra #${ctx.order}.`, `Se guardarán con tu compra #${ctx.order}.`) : T('Se guardarán con tu compra.', 'Se guardarán con tu compra.')}</p>
        <label class="sa-f"><span>${T('¿Algo más que quieras contarnos?', '¿Algo más que quieras contarnos?')} <small>(${T('opcional', 'opcional')})</small></span><textarea id="saNote" rows="2" maxlength="500" placeholder="${T('Ej: el largo que te gusta, para cuándo la necesitás…', 'Ej: el largo que te gusta, para cuándo la necesitas…')}">${esc(note)}</textarea></label>`;
      foot.innerHTML = `<button class="btn block" data-add>${ctx.order || ctx.checkout ? T('Guardar mis medidas', 'Guardar mis medidas') : T('Agregar al carrito', 'Añadir al carrito')}</button>`;
      el.querySelector('#saNote').oninput = e => { note = e.target.value; };
      foot.querySelector('[data-add]').onclick = () => finish({ size: ctx.size, custom, measures: out() });
    }
    el.querySelectorAll('[data-k]').forEach(i => i.oninput = () => { vals[i.dataset.k] = i.value.replace(/[^\d.,]/g, ''); });
    el.querySelectorAll('[data-wa]').forEach(b => b.onclick = wa);
    el.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => finish({ size: ctx.size, measures: null }));
    const nx = foot.querySelector('[data-next]'); if (nx) nx.onclick = next;
    const f1 = body_.querySelector('input'); if (f1 && step < 2) setTimeout(() => f1.focus({ preventScroll: true }), 50);
  };
  const measSummary = () => { const t = fields.filter(f => vals[f.key]).map(f => `${f.name} ${vals[f.key]} ${f.unit}`).join(' · '); return t ? `<p class="sa-sum">${esc(t)} · Calce ${esc(fit.toLowerCase())}</p>` : ''; };
  const next = () => {
    if (step === 0) {
      const a = Number(String(vals.altura).replace(',', '.')), w = Number(String(vals.peso).replace(',', '.'));
      if (!(a >= 120 && a <= 215)) return toast(T('Poné tu altura en cm (ej: 165)', 'Indica tu altura en cm (ej: 165)'));
      if (!(w >= 30 && w <= 200)) return toast(T('Poné tu peso en kg (ej: 58)', 'Indica tu peso en kg (ej: 58)'));
      if (!body.length) step = 1;
    }
    if (step === 1) {
      const bad = body.find(f => vals[f.key] && !(Number(String(vals[f.key]).replace(',', '.')) >= 10 && Number(String(vals[f.key]).replace(',', '.')) <= 200));
      if (bad) return toast(`${T('Revisá', 'Revisa')} ${bad.name.toLowerCase()} (${T('en cm', 'en cm')})`);
      if (custom && !body.some(f => vals[f.key])) return toast(T('Completá al menos una medida', 'Completa al menos una medida'));
    }
    step = Math.min(steps.length - 1, step + 1); draw();
  };
  el.querySelector('.sa-prev').onclick = () => { step = Math.max(0, step - 1); draw(); };
  el.querySelector('.sa').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); next(); } });
  draw();
}

// Tabla de talles (se abre sobre la prenda)
function sizeChart(p) {
  const c = p.size_chart; if (!c) return;
  const el = document.createElement('div'); el.className = 'sc-modal';
  el.innerHTML = `<div class="sc-box" role="dialog" aria-label="${esc(c.name)}"><button class="sc-x" aria-label="Cerrar">×</button>
    <h3>${esc(c.name)}</h3>
    <div class="sc-scroll"><table><thead><tr>${c.columns.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${c.rows.map(r => `<tr>${r.map((x, i) => i ? `<td>${esc(x)}</td>` : `<th>${esc(x)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${c.note ? `<p class="muted">${esc(c.note)}</p>` : ''}
    </div>`;
  const close = () => el.remove();
  el.onclick = e => { if (e.target === el) close(); };
  el.querySelector('.sc-x').onclick = close;
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  document.body.appendChild(el);
}

// ---------- Gift card ----------
function giftCard() {
  const amounts = STORE.settings.gift_amounts || [];
  if (!amounts.length) return notFound();
  document.title = 'Gift Card · Juana Love Macramé';
  let amount = amounts[Math.min(1, amounts.length - 1)];
  app.innerHTML = `
    <section class="gc-page">
      <div class="gc-visual"><div class="gc-card" id="gcCard"><span class="gc-logo">Juana Love<i>macrame</i></span><span class="gc-label">Gift Card</span><b id="gcAmount"></b></div></div>
      <div class="gc-info">
        <div class="crumbs"><a href="#/">Inicio</a> · Gift Card</div>
        <h1>Gift Card</h1>
        <p class="muted" style="margin:10px 0 22px">${T('Regalá una pieza tejida a mano. Quien la recibe elige lo que más le guste en la tienda.', 'Regala una pieza tejida a mano. Quien la recibe elige lo que más le guste en la tienda.')}</p>
        <div class="sizes-label">Monto</div>
        <div class="sizes gc-amounts">${amounts.map(a => `<button type="button" class="size" data-a="${a}">${money(a)}</button>`).join('')}</div>
        <div class="fields" style="margin-top:20px">
          <div class="field full"><label>${T('Para (nombre de quien la recibe)', 'Para (nombre de quien la recibe)')}</label><input id="gcTo" maxlength="120"></div>
          <div class="field full"><label>Mensaje (opcional)</label><textarea id="gcMsg" rows="3" maxlength="300"></textarea></div>
        </div>
        <button class="btn block" id="gcAdd" style="margin-top:18px">Agregar al carrito</button>
        <ul class="gc-notes">
          <li>${T('Es digital: se suma a tu carrito y la pagás junto con tu compra. Cuando se confirma el pago, te llega el código a tu email para que se lo regales.', 'Es digital: se añade a tu carrito y la pagas junto con tu compra. Cuando se confirma el pago, te llega el código a tu email para que se lo regales.')}</li>
          <li>${T('Se usa en la tienda poniendo el código al finalizar la compra. Si sobra saldo, queda para la próxima.', 'Se usa en la tienda poniendo el código al finalizar la compra. Si sobra saldo, queda para la próxima.')}</li>
          <li>${T('Vale para compras en Argentina, en pesos.', 'Vale para compras en Europa, en euros.')}</li>
        </ul>
      </div>
    </section>`;
  const draw = () => {
    $('#gcAmount').textContent = money(amount);
    app.querySelectorAll('[data-a]').forEach(b => b.classList.toggle('active', Number(b.dataset.a) === amount));
  };
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { amount = Number(b.dataset.a); draw(); });
  draw();
  $('#gcAdd').onclick = () => {
    cart.push({ product_id: 0, gift: { amount, to: $('#gcTo').value.trim(), email: '', message: $('#gcMsg').value.trim() }, key: 'g' + Date.now(), slug: '', name: 'Gift Card', price: amount, image: '', variant: '', qty: 1, max: 1, stock: null });
    saveCart(); openCart(); toast(T('Gift card agregada al carrito', 'Gift card añadida al carrito'));
    $('#gcTo').value = ''; $('#gcMsg').value = '';
  };
}

const PAY_LABEL = { paypal: 'PayPal', bizum: 'Bizum', transferencia: 'Transferencia bancaria', efectivo: 'Efectivo', mercadopago: 'Mercado Pago' };
const payHint = m => ({
  paypal: 'Con tarjeta o con tu cuenta PayPal.',
  bizum: 'Te mostramos el número al confirmar el pedido.',
  transferencia: T('Te mostramos el alias y el CBU al confirmar el pedido.', 'Te mostramos el IBAN al confirmar el pedido.'),
  efectivo: T('Solo para retiro en persona.', 'Solo para recogida en persona.'),
  mercadopago: 'Tarjeta de crédito, débito o dinero en cuenta.',
})[m];

function checkout() {
  const s = STORE.settings, pays = STORE.payments || [];
  if (!cart.length) { app.innerHTML = `<div class="done"><h1>Tu carrito está vacío</h1><p style="margin:20px 0">${T("Agregá algo lindo antes de finalizar.", "Añade algo bonito antes de finalizar.")}</p><a class="btn" href="#/tienda">Ir a la tienda</a></div>`; return; }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('jl_customer') || '{}'); } catch {}
  if (!SESS.flags.checkout) { SESS.flags.checkout = 1; saveSess(); track('checkout', { first: 1 }); adEvent('InitiateCheckout'); }
  const digital = cartDigital();
  let ship = digital ? 'digital' : saved.shipping_method === 'recogida' ? 'recogida' : 'envio';
  let gift = null; // gift card aplicada: { code, balance }
  let pay = pays.includes(saved.payment_method) ? saved.payment_method : pays[0];
  const disc = Number(s.transfer_discount || 0);
  app.innerHTML = `
    <form class="checkout" id="ckForm" novalidate>
      <div>
        <h1>Finalizar compra</h1>
        <h3>1. Tus datos</h3>
        <div class="fields">
          <div class="field full"><label>Nombre y apellidos *</label><input name="customer_name" required autocomplete="name"></div>
          <div class="field"><label>Email *</label><input name="customer_email" type="email" required autocomplete="email"></div>
          <div class="field"><label>Teléfono / WhatsApp *</label><input name="customer_phone" type="tel" required autocomplete="tel" placeholder="${T('11 1234 5678', '+34 600 000 000')}"></div>
          <div class="field"><label>${T('DNI (opcional)', 'DNI / NIE (opcional)')}</label><input name="customer_dni"></div>
        </div>
        <div id="shipSec" ${digital ? 'style="display:none"' : ''}>
        <h3>2. Entrega</h3>
        <label class="opt" data-ship="envio"><input type="radio" name="shipping_method" value="envio"><div><b>Envío a domicilio</b><small>${T('A todo el país', 'Dentro de España')} · ${esc(s.shipping_days)}</small></div><span class="r" id="shipPrice"></span></label>
        <label class="opt" data-ship="recogida"><input type="radio" name="shipping_method" value="recogida"><div><b>${T('Retiro en persona', 'Recogida en persona')}</b><small>${esc(s.pickup_address)}</small></div><span class="r">Gratis</span></label>
        <div class="fields" id="addr" style="margin-top:12px">
          <div class="field full"><label>Dirección (calle, número, piso) *</label><input name="address" autocomplete="street-address"></div>
          <div class="field"><label>Ciudad *</label><input name="city" autocomplete="address-level2"></div>
          <div class="field"><label>Provincia *</label><input name="province" autocomplete="address-level1"></div>
          <div class="field"><label>Código postal *</label><input name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="${T(8, 5)}"></div>
        </div>
        </div>
        <div id="measSec"></div>
        ${digital ? `<div class="box" style="margin-top:22px">${T('Tu pedido es solo de gift cards: no hay envío. Te mandamos el código por email o WhatsApp cuando se confirma el pago.', 'Tu pedido es solo de gift cards: no hay envío. Te enviamos el código por email o WhatsApp cuando se confirma el pago.')}</div>` : ''}
        <div id="paySec"><h3><span id="payNum">${digital ? '2' : '3'}</span>. Pago</h3>
        ${pays.map(m => `<label class="opt" data-pay="${m}"><input type="radio" name="payment_method" value="${m}"><div><b>${PAY_LABEL[m]}</b><small>${payHint(m)}</small></div>${m === 'transferencia' && disc ? `<span class="r" style="color:var(--oliva)">-${disc}%</span>` : ''}</label>`).join('') || `<p class="muted">${T('Todavía no hay medios de pago activos. Escribinos por WhatsApp.', 'Todavía no hay medios de pago activos. Escríbenos por WhatsApp.')}</p>`}
        </div>
        <div class="field" style="margin-top:16px"><label>Notas para el pedido (opcional)</label><textarea name="notes" rows="2"></textarea></div>
        <label class="terms"><input type="checkbox" name="marketing"> <span>${T('Quiero recibir novedades y promos por email y WhatsApp. Me puedo dar de baja cuando quiera.', 'Quiero recibir novedades y promociones por email y WhatsApp. Puedo darme de baja cuando quiera.')}</span></label>
        <label class="terms"><input type="checkbox" name="accept_terms"> <span>He leído y acepto la <a href="#/privacidad" target="_blank">política de privacidad</a> y las <a href="#/devoluciones" target="_blank">condiciones de compra y devoluciones</a>.</span></label>
        <div id="ckErr"></div>
      </div>
      <aside class="summary">
        <h3 style="margin-top:0">Resumen</h3>
        ${cart.map(i => `<div class="citem">${i.gift ? giftThumb(i.price) : `<img src="${esc(i.image)}" alt="">`}<div>${esc(i.name)}${itemDetails(i)}<div class="var">x${i.qty}</div>${itemMto(i) ? `<div class="var mto-note">${esc(mtoText(i.mto_days))}</div>` : ''}</div><span class="price">${money(i.price * i.qty)}</span></div>`).join('')}
        <div class="gc-apply"><input id="gcCode" placeholder="${T('¿Tenés una gift card? Código', '¿Tienes una gift card? Código')}" autocomplete="off"><button type="button" class="btn ghost" id="gcApply">Aplicar</button></div>
        <div id="gcInfo"></div>
        <div style="margin-top:16px" id="totals"></div>
        <button class="btn block" id="payBtn" type="submit">Confirmar pedido</button>
        <p class="muted" style="font-size:12px;margin-top:10px">Reservamos tus productos al confirmar. ${T('Precios finales.', 'Precios con IVA incluido.')}</p>
      </aside>
    </form>`;
  const f = $('#ckForm');
  for (const [k, v] of Object.entries(saved)) if (f.elements[k] && f.elements[k].type !== 'radio' && f.elements[k].type !== 'checkbox') f.elements[k].value = v;
  const calc = () => {
    if (pay === 'efectivo' && ship !== 'recogida') pay = pays.find(m => m !== 'efectivo');
    const sub = cartSubtotal(), pd = promoDiscount(), phys = physicalSubtotal();
    const free = Number(s.free_shipping_from || 0);
    const shipCost = ship === 'envio' ? (free && phys >= free ? 0 : Number(s.shipping_cost || 0)) : 0;
    let d = pay === 'transferencia' ? Math.round(phys * disc) / 100 : 0;
    // misma cuenta que el servidor: si la gift card cubre todo, no hay descuento ni pago
    let ga = 0;
    if (gift) { if (gift.balance >= sub - pd + shipCost) { d = 0; ga = sub - pd + shipCost; } else ga = Math.min(gift.balance, sub - pd - d + shipCost); }
    const total = Math.max(0, Math.round((sub - pd - d + shipCost - ga) * 100) / 100);
    covered = !!gift && total === 0;
    $('#shipPrice').textContent = free && phys >= free ? 'Gratis' : money(s.shipping_cost);
    $('#totals').innerHTML = `<div class="row"><span>Subtotal</span><span class="price">${money(sub)}</span></div>
      ${promoRows()}
      ${d ? `<div class="row" style="color:var(--oliva)"><span>Descuento transferencia</span><span>−${money(d)}</span></div>` : ''}
      ${digital ? '' : `<div class="row"><span>Envío</span><span>${shipCost ? money(shipCost) : 'Gratis'}</span></div>`}
      ${ga ? `<div class="row" style="color:var(--oliva)"><span>Gift card ${esc(gift.code)}</span><span>−${money(ga)}</span></div>` : ''}
      <div class="row total"><span>Total</span><span class="price">${money(total)}</span></div>`;
    $('#paySec').style.display = covered ? 'none' : '';
    $('#addr').style.display = ship === 'envio' ? '' : 'none';
    f.querySelectorAll('[data-ship]').forEach(o => { o.classList.toggle('active', o.dataset.ship === ship); o.querySelector('input').checked = o.dataset.ship === ship; });
    f.querySelectorAll('[data-pay]').forEach(o => {
      const dis = o.dataset.pay === 'efectivo' && ship !== 'recogida';
      o.style.opacity = dis ? .45 : 1; o.querySelector('input').disabled = dis;
      o.style.display = digital && o.dataset.pay === 'efectivo' ? 'none' : '';
      o.classList.toggle('active', o.dataset.pay === pay); o.querySelector('input').checked = o.dataset.pay === pay;
    });
  };
  f.querySelectorAll('[data-ship] input').forEach(i => i.onchange = () => { ship = i.value; calc(); });
  f.querySelectorAll('[data-pay] input').forEach(i => i.onchange = () => { pay = i.value; calc(); });
  let covered = false;
  $('#gcApply').onclick = async () => {
    const code = $('#gcCode').value.trim();
    if (gift) { gift = null; $('#gcCode').value = ''; $('#gcCode').disabled = false; $('#gcApply').textContent = 'Aplicar'; $('#gcInfo').innerHTML = ''; return calc(); }
    if (!code) return;
    $('#gcApply').disabled = true;
    try {
      gift = await api('/api/giftcard/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, region: REGION }) });
      $('#gcInfo').innerHTML = `<p class="gc-ok">${T('Gift card aplicada', 'Gift card aplicada')} · ${T('saldo', 'saldo')} ${money(gift.balance)}</p>`;
      $('#gcCode').value = gift.code; $('#gcCode').disabled = true; $('#gcApply').textContent = 'Quitar';
    } catch (ex) { gift = null; $('#gcInfo').innerHTML = `<p class="gc-err">${esc(ex.message)}</p>`; }
    $('#gcApply').disabled = false; calc();
  };
  $('#gcCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#gcApply').click(); } });
  calc();
  // 3. Tus medidas: las prendas que se confeccionan piden medidas acá mismo (si no, se piden al final)
  const measLines = () => cart.map((it, idx) => ({ it, idx, p: !it.gift && PRODUCTS.find(p => p.id === it.product_id) })).filter(x => x.p && (x.p.measure_fields || []).length);
  const drawMeas = () => {
    const box = $('#measSec'), list = measLines(), n = digital ? 2 : 3;
    $('#payNum').textContent = list.length ? n + 1 : n;
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<h3>${n}. ${T('Tus medidas', 'Tus medidas')}</h3>
      <p class="muted" style="font-size:14px;margin:-4px 0 12px">${T('Las usamos para confeccionar tu prenda. Se guardan con tu compra.', 'Las usamos para confeccionar tu prenda. Se guardan con tu compra.')}</p>
      ${list.map(({ it, idx }) => { const m = it.measures, has = m && (m.values || []).length;
        return `<div class="opt meas-line ${has || (m && m.whatsapp) ? 'is-ok' : ''}"><img src="${esc(it.image)}" alt=""><div>
          <b>${esc(it.name)}</b>${it.variant && it.variant !== 'Única' ? `<small>${esc(it.variant)}</small>` : ''}
          ${has ? `<small class="meas-ok">✓ ${esc(mText(m))}</small>` : m && m.whatsapp ? `<small class="meas-ok">✓ ${T('Las mandás por WhatsApp después de comprar', 'Las envías por WhatsApp después de comprar')}</small>` : ''}</div>
          <button type="button" class="btn ${has || (m && m.whatsapp) ? 'ghost' : ''} sm" data-meas="${idx}">${has || (m && m.whatsapp) ? T('Editar', 'Editar') : T('Cargar mis medidas', 'Indicar mis medidas')}</button></div>`; }).join('')}`;
    box.querySelectorAll('[data-meas]').forEach(b => b.onclick = () => {
      const idx = Number(b.dataset.meas), it = cart[idx], p = PRODUCTS.find(p => p.id === it.product_id);
      sizeAssistant(p, { size: '', custom: !!it.custom, color: '', sizes: [], single: true, checkout: true, label: it.name + (it.variant && it.variant !== 'Única' ? ' · ' + it.variant : '') }, r => {
        if (r && r.measures) { cart[idx].measures = r.measures; saveCart(); drawMeas(); toast(T('Guardamos tus medidas', 'Hemos guardado tus medidas')); }
      });
    });
  };
  drawMeas();
  f.onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    data.shipping_method = ship; data.payment_method = pay; data.accept_terms = f.elements.accept_terms.checked; data.marketing = f.elements.marketing.checked;
    const err = msg => { $('#ckErr').innerHTML = `<div class="error">${esc(msg)}</div>`; };
    if (!data.customer_name || !data.customer_email || !data.customer_phone) return err(T('Completá nombre, email y teléfono.', 'Completa nombre, email y teléfono.'));
    if (!/^\S+@\S+\.\S+$/.test(data.customer_email)) return err(T('Revisá el email.', 'Revisa el email.'));
    if (ship === 'envio' && !(data.address && data.city && data.province && data.zip)) return err(T('Completá la dirección de envío.', 'Completa la dirección de envío.'));
    if (gift) data.gift_code = gift.code;
    if (!pay && !covered) return err(T('Elegí un medio de pago.', 'Elige un medio de pago.'));
    if (!data.accept_terms) return err(T('Tenés que aceptar la política de privacidad y las condiciones de compra.', 'Tienes que aceptar la política de privacidad y las condiciones de compra.'));
    try { localStorage.setItem('jl_customer', JSON.stringify({ ...data, notes: '', accept_terms: '' })); } catch {}
    $('#payBtn').disabled = true; $('#payBtn').textContent = 'Procesando…';
    try {
      const order = await api('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, region: REGION, sid: SESS.id, source: SESS.src, ch: SESS.ch, items: cart.map(i => i.gift ? { gift: i.gift } : { product_id: i.product_id, variant: i.variant, qty: i.qty, options: i.options || {}, ...(i.measures ? { measures: i.measures } : {}), ...(i.custom ? { custom: true, color: i.color || '' } : {}) }) }) });
      cart = []; saveCart();
      try { sessionStorage.setItem('jl_last_order', JSON.stringify(order)); } catch {}
      window.__lastOrder = order;
      adEvent('Purchase', order);
      RAW_PRODUCTS = await api('/api/products'); PRODUCTS = localize(RAW_PRODUCTS);
      if (order.payment && order.payment.method === 'mercadopago' && order.payment.mp_ready && !order.paid) {
        $('#payBtn').textContent = T('Te llevamos a Mercado Pago…', 'Te llevamos a Mercado Pago…');
        try { const r = await api('/api/mp/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: order.number, access: order.access }) }); location.href = r.url; return; }
        catch { /* si falla, la página de gracias muestra el botón para reintentar */ }
      }
      location.hash = '#/gracias';
    } catch (ex) { err(ex.message); $('#payBtn').disabled = false; $('#payBtn').textContent = 'Confirmar pedido'; }
  };
}

function copyBtn(text, label) { return `<button type="button" class="copy" data-copy="${esc(text)}" data-label="${esc(label)}">Copiar</button>`; }

function thanks() {
  let o = window.__lastOrder;
  try { o = o || JSON.parse(sessionStorage.getItem('jl_last_order') || 'null'); } catch {}
  if (!o) { location.hash = '#/'; return; }
  const p = o.payment, paid = o.paid;
  const ref = `Pedido ${o.number}`;
  const msg = `¡Hola! Hice el pedido #${o.number} por ${money(o.total)} a nombre de ${o.name}.` + (['transferencia', 'bizum', 'mercadopago'].includes(p.method) && !paid ? ' Te envío el comprobante.' : '');
  let box = '';
  if (paid) box = `<p><b>${p.method === 'giftcard' ? T('¡Listo! Tu gift card cubrió todo el pedido.', '¡Listo! Tu gift card cubrió todo el pedido.') : '¡Pago recibido!'}</b> Ya estamos preparando tu pedido.</p>`;
  else if (p.method === 'paypal') box = `<p><b>Paga ${money(o.total)} con PayPal</b> para confirmar tu pedido:</p><div id="ppBox" style="margin-top:14px;max-width:420px"></div><div id="ppErr"></div>`;
  else if (p.method === 'bizum') box = `<p><b>Envía ${money(o.total)} por Bizum a:</b></p>
    <p>Teléfono: <b>${esc(p.bizum_phone || 'te lo enviamos por WhatsApp')}</b> ${p.bizum_phone ? copyBtn(p.bizum_phone, 'Número copiado') : ''}</p>
    <p>Concepto: <b>${esc(ref)}</b> ${copyBtn(ref, 'Concepto copiado')}</p>
    <p class="muted" style="margin-top:10px">Cuando recibamos el Bizum, preparamos tu pedido.</p>`;
  else if (p.method === 'mercadopago' && p.mp_ready) box = `<p><b>Pagá ${money(o.total)} con Mercado Pago</b></p>
    <p style="margin-top:12px"><button class="btn" id="mpPay" style="background:#009EE3;border-color:#009EE3">Pagar con Mercado Pago</button></p>
    <p class="muted" style="margin-top:10px">Pagás con tarjeta, en cuotas o con dinero en cuenta. Cuando se acredita, tu pedido se confirma solo.</p><div id="mpErr"></div>`;
  else if (p.method === 'mercadopago') box = `<p><b>Pagá ${money(o.total)} con Mercado Pago</b></p>
    ${p.mp_link ? `<p style="margin-top:12px"><a class="btn" target="_blank" rel="noopener" href="${esc(p.mp_link)}" style="background:#009EE3;border-color:#009EE3">Pagar con Mercado Pago</a></p>
    <p class="muted" style="margin-top:10px">Ingresá el monto exacto (${money(o.total)}) y en el detalle poné "${esc(ref)}". Cuando se acredite, preparamos tu pedido.</p>`
    : `<p class="muted" style="margin-top:10px">Te mandamos el link de pago por WhatsApp. Si querés, escribinos ahora.</p>`}`;
  else if (p.method === 'transferencia' && o.region === 'ar') box = `<p><b>Transferí ${money(o.total)} a:</b></p>
    <p>Alias: <b>${esc(p.alias || 'te lo mandamos por WhatsApp')}</b> ${p.alias ? copyBtn(p.alias, 'Alias copiado') : ''}</p>
    ${p.cbu ? `<p>CBU/CVU: <b>${esc(p.cbu)}</b> ${copyBtn(p.cbu.replace(/\s/g, ''), 'CBU copiado')}</p>` : ''}
    ${p.holder ? `<p>Titular: ${esc(p.holder)}</p>` : ''}
    <p class="muted" style="margin-top:10px">Mandanos el comprobante por WhatsApp así preparamos tu pedido.</p>`;
  else if (p.method === 'transferencia') box = `<p><b>Transfiere ${money(o.total)} a:</b></p>
    <p>IBAN: <b>${esc(p.iban || 'te lo enviamos por WhatsApp')}</b> ${p.iban ? copyBtn(p.iban.replace(/\s/g, ''), 'IBAN copiado') : ''}</p>
    ${p.holder ? `<p>Titular: ${esc(p.holder)}</p>` : ''}
    <p>Concepto: <b>${esc(ref)}</b> ${copyBtn(ref, 'Concepto copiado')}</p>
    <p class="muted" style="margin-top:10px">Envíanos el justificante por WhatsApp para preparar tu pedido antes.</p>`;
  else box = T(`<p>Pagás ${money(o.total)} en efectivo al retirar. Te escribimos para coordinar.</p>`, `<p>Pagas ${money(o.total)} en efectivo al recoger. Te escribimos para coordinar.</p>`);
  app.innerHTML = `<div class="done">
    <p class="muted">Pedido #${o.number}</p>
    <h1>¡Gracias, ${esc(String(o.name).split(' ')[0])}!</h1>
    <p style="margin-top:16px">${o.digital ? T('Recibimos tu pedido.', 'Hemos recibido tu pedido.') : T('Recibimos tu pedido y reservamos tus productos.', 'Hemos recibido tu pedido y reservado tus productos.')}${o.mailed ? ` ${T('Te mandamos el detalle a', 'Te hemos enviado el detalle a')} <b>${esc(o.email || '')}</b>.` : ''}</p>
    ${(o.items || []).some(i => i.gift) ? `<div class="box" style="text-align:left"><b>Gift card${(o.items || []).filter(i => i.gift).length > 1 ? 's' : ''}:</b> ${T('cuando se confirme el pago te llega el código a tu email para que se lo regales.', 'cuando se confirme el pago te llega el código a tu email para que se lo regales.')}</div>` : ''}
    ${o.gift_applied ? `<p class="muted">${T('Usaste', 'Usaste')} ${money(o.gift_applied)} ${T('de tu gift card.', 'de tu gift card.')}</p>` : ''}
    ${(o.items || []).some(i => i.made_to_order) ? `<div class="box mto-box" style="text-align:left"><b>Tu pedido incluye piezas por encargo.</b> ${T('Las empezamos a tejer cuando se acredita el pago', 'Las empezamos a tejer cuando se confirma el pago')}${[...new Set(o.items.filter(i => i.made_to_order && i.mto_days).map(i => i.mto_days))].length ? ` y están listas en aprox. ${esc([...new Set(o.items.filter(i => i.made_to_order && i.mto_days).map(i => i.mto_days))].join(' / '))}` : ''}; después se envían (${esc(STORE.settings.shipping_days)}). ${T('Te avisamos cuando salgan.', 'Te avisamos cuando salgan.')}</div>` : ''}
    <div class="box">${box}</div>
    <div id="measBox"></div>
    <a class="btn ${p.method === 'paypal' && !paid ? 'ghost' : ''}" target="_blank" rel="noopener" href="https://wa.me/${esc(o.whatsapp)}?text=${encodeURIComponent(msg)}">Escribir por WhatsApp</a>
    ${(o.items || []).some(i => i.measures && i.measures.whatsapp) ? `<div class="box mto-box" style="text-align:left"><b>${T('Falta un paso: mandanos tus medidas', 'Falta un paso: envíanos tus medidas')}</b><p style="margin-top:6px">${T('Elegiste pasarlas por WhatsApp para', 'Elegiste enviarlas por WhatsApp para')} ${esc(o.items.filter(i => i.measures && i.measures.whatsapp).map(i => i.name).join(', '))}. ${T('Sin las medidas no podemos empezar.', 'Sin las medidas no podemos empezar.')}</p>
      <p style="margin-top:10px"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(o.whatsapp)}?text=${encodeURIComponent(`¡Hola! Te paso mis medidas para la compra #${o.number} (${o.items.filter(i => i.measures && i.measures.whatsapp).map(i => i.name).join(', ')}):\nAltura: \nPeso: \nBusto: \nCintura: \nCadera: `)}">${T('Mandar mis medidas por WhatsApp', 'Enviar mis medidas por WhatsApp')}</a></p></div>` : ''}
    ${(o.items || []).length ? `<div class="box summary" style="text-align:left"><b>${T('Resumen de tu compra', 'Resumen de tu compra')}</b>
      ${o.items.map(i => `<div class="citem">${i.gift ? giftThumb(i.price) : `<img src="${esc(i.image)}" alt="">`}<div>${esc(i.name)}${itemDetails(i)}<div class="var">x${i.qty}</div></div><span class="price">${money(i.price * i.qty)}</span></div>`).join('')}
      <div class="row total"><span>Total</span><span class="price">${money(o.total)}</span></div></div>` : ''}
    <div class="box help-box"><b>${T('¿Tenés alguna pregunta?', '¿Tienes alguna pregunta?')}</b>
      <p>${T('Escribinos por mail o por WhatsApp con tu número de compra', 'Escríbenos por email o por WhatsApp con tu número de compra')} <b>#${o.number}</b>${(o.items || []).some(i => i.measures) ? T(' (por ejemplo, si querés corregir alguna medida)', ' (por ejemplo, si quieres corregir alguna medida)') : ''}.</p>
      <p class="help-links">${STORE.settings.email || BASE_SETTINGS.email ? `<a href="mailto:${esc(STORE.settings.email || BASE_SETTINGS.email)}?subject=${encodeURIComponent('Compra #' + o.number)}">✉ ${esc(STORE.settings.email || BASE_SETTINGS.email)}</a>` : ''}<a target="_blank" rel="noopener" href="https://wa.me/${esc(o.whatsapp)}?text=${encodeURIComponent(`¡Hola! Tengo una consulta sobre mi compra #${o.number}`)}">WhatsApp</a></p></div>
    <p style="margin-top:20px"><a href="#/tienda" style="text-decoration:underline">Seguir comprando</a></p></div>`;
  app.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast(b.dataset.label); } catch { toast(b.dataset.copy); }
  });
  if (p.method === 'paypal' && !paid) mountPayPal(o);
  measuresAfterPurchase(o);
  const mpb = $('#mpPay');
  if (mpb) mpb.onclick = async () => {
    mpb.disabled = true; mpb.textContent = 'Conectando…';
    try { const r = await api('/api/mp/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: o.number, access: o.access }) }); location.href = r.url; }
    catch (ex) { $('#mpErr').innerHTML = `<div class="error">${esc(ex.message)}</div>`; mpb.disabled = false; mpb.textContent = 'Pagar con Mercado Pago'; }
  };
}

// Después de pagar: "¿Querés completar tus medidas para este pedido?" (Sí / No)
function measuresAfterPurchase(o) {
  const host = $('#measBox'); if (!host) return;
  const byId = (id, it) => it.measure_fields ? { id, name: it.name, measure_fields: it.measure_fields, variants: [], custom_size: false } : RAW_PRODUCTS.find(p => p.id === id) || PRODUCTS.find(p => p.id === id);
  const todo = () => (o.items || []).map((it, index) => ({ it, index, p: !it.gift && byId(it.product_id, it) }))
    .filter(x => x.p && (x.p.measure_fields || []).length && !(x.it.measures && ((x.it.measures.values || []).length || x.it.measures.whatsapp)));
  const draw = () => {
    const list = todo();
    const done = (o.items || []).filter(i => i.measures && (i.measures.values || []).length);
    if (!list.length) {
      host.innerHTML = done.length ? `<div class="box meas-box"><b>✓ ${T('Guardamos tus medidas', 'Hemos guardado tus medidas')}</b><p class="muted" style="margin-top:6px">${T('Quedaron guardadas con tu compra', 'Quedaron guardadas con tu compra')} #${o.number}.</p></div>` : '';
      return;
    }
    let skipped = false; try { skipped = sessionStorage.getItem('jl_meas_no_' + o.number) === '1'; } catch {}
    host.innerHTML = skipped
      ? `<div class="box meas-box"><p class="muted">${T('¿Cambiaste de idea?', '¿Has cambiado de idea?')} <button class="sa-link" data-yes style="display:inline">${T('Completar mis medidas', 'Completar mis medidas')}</button></p></div>`
      : `<div class="box meas-box"><b>${T('¿Querés completar tus medidas para este pedido?', '¿Quieres completar tus medidas para este pedido?')}</b>
        <p class="muted" style="margin-top:6px">${T('Las usamos para confeccionar', 'Las usamos para confeccionar')} ${esc(list.map(x => x.it.name).filter((v, i, a) => a.indexOf(v) === i).join(', '))}.</p>
        <div class="meas-btns"><button class="btn" data-yes>${T('Sí', 'Sí')}</button><button class="btn ghost" data-no>No</button></div></div>`;
    const yes = host.querySelector('[data-yes]'), no = host.querySelector('[data-no]');
    if (yes) yes.onclick = start;
    if (no) no.onclick = () => { try { sessionStorage.setItem('jl_meas_no_' + o.number, '1'); } catch {} draw(); };
  };
  const start = () => {
    const list = todo(), out = [];
    const step = k => {
      if (k >= list.length) return send(out);
      const { it, index, p } = list[k];
      sizeAssistant(p, { size: '', custom: !!it.custom, color: '', sizes: [], single: true, order: o.number,
        label: list.length > 1 ? `${it.name}${it.variant ? ' · ' + it.variant : ''} (${k + 1}/${list.length})` : it.name + (it.variant ? ' · ' + it.variant : ''),
        onCancel: () => { if (out.length) send(out); } },
        r => { if (r && r.measures) out.push({ index, measures: r.measures }); setTimeout(() => step(k + 1), 320); });
    };
    step(0);
  };
  const send = async items => {
    if (!items.length) return;
    try {
      const r = await api('/api/orders/measures', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: o.number, access: o.access, items }) });
      o.items = r.items; try { sessionStorage.setItem('jl_last_order', JSON.stringify(o)); } catch {}
      toast(T('¡Listo! Guardamos tus medidas con tu compra.', '¡Listo! Hemos guardado tus medidas con tu compra.'));
      if (o.standalone) measuresPage(o); else thanks();
    } catch (ex) { toast(ex.message); }
  };
  draw();
}

// Link del mail: ?medidas=N&k=… → página para cargar las medidas de esa compra
async function measuresLink() {
  const q = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname + '#/');
  try {
    const o = await api('/api/orders/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: q.get('medidas'), access: q.get('k') }) });
    o.standalone = true; measuresPage(o);
  } catch (ex) { toast(ex.message); location.hash = '#/'; }
}
function measuresPage(o) {
  document.title = 'Tus medidas · Juana Love Macramé';
  app.innerHTML = `<div class="done"><p class="muted">${T('Compra', 'Compra')} #${o.number}</p><h1>${T('Hola', 'Hola')}, ${esc(String(o.name || '').split(' ')[0])}</h1>
    <div id="measBox"></div><p style="margin-top:20px"><a href="#/tienda" style="text-decoration:underline">${T('Ir a la tienda', 'Ir a la tienda')}</a></p></div>`;
  try { sessionStorage.removeItem('jl_meas_no_' + o.number); } catch {}
  measuresAfterPurchase(o);
}

// Vuelta desde Mercado Pago (?mp=N&payment_id=…) o link de pago del mail (?pagar=N&k=…)
async function mpReturn() {
  const q = new URLSearchParams(location.search);
  if (q.get('pagar') && q.get('k')) {
    history.replaceState(null, '', location.pathname);
    try { const r = await api('/api/mp/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: q.get('pagar'), access: q.get('k') }) }); location.href = r.url; return true; }
    catch (ex) { app.innerHTML = `<div class="done"><h1>No pudimos abrir el pago</h1><p style="margin-top:14px">${esc(ex.message)}</p><p style="margin-top:20px"><a class="btn" href="#/">Volver a la tienda</a></p></div>`; return true; }
  }
  if (!q.get('mp')) return false;
  const number = Number(q.get('mp')), pid = q.get('payment_id') || q.get('collection_id');
  history.replaceState(null, '', location.pathname + '#/gracias');
  let res = { paid: false, status: q.get('status') || q.get('collection_status') || '' };
  if (pid && pid !== 'null') { try { res = await api('/api/mp/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, payment_id: pid }) }); } catch {} }
  let o = null; try { o = JSON.parse(sessionStorage.getItem('jl_last_order') || 'null'); } catch {}
  if (o && o.number === number) {
    if (res.paid) { markPaid(o); return true; }
    location.hash = '#/gracias'; thanks();
    const pending = /pending|in_process/.test(res.status);
    $('#mpErr') && ($('#mpErr').innerHTML = `<div class="${pending ? 'box' : 'error'}" style="margin-top:12px">${pending ? 'Tu pago está en proceso. Cuando Mercado Pago lo acredite, te llega un mail y tu pedido se confirma solo.' : 'El pago no se completó. Podés intentarlo de nuevo.'}</div>`);
    return true;
  }
  app.innerHTML = `<div class="done"><p class="muted">Pedido #${number}</p><h1>${res.paid ? '¡Pago recibido!' : /pending|in_process/.test(res.status) ? 'Pago en proceso' : 'El pago no se completó'}</h1>
    <p style="margin-top:16px">${res.paid ? 'Gracias por tu compra. Te mandamos el detalle por mail y ya estamos preparando tu pedido.' : /pending|in_process/.test(res.status) ? 'Cuando Mercado Pago lo acredite, te llega un mail y tu pedido se confirma solo.' : 'Podés volver a intentarlo desde el link de pago que te llegó por mail, o escribinos por WhatsApp.'}</p>
    <p style="margin-top:20px"><a class="btn" href="#/tienda">Seguir comprando</a></p></div>`;
  return true;
}

function markPaid(o) {
  o.paid = true;
  try { sessionStorage.setItem('jl_last_order', JSON.stringify(o)); } catch {}
  window.__lastOrder = o;
  thanks();
}

function mountPayPal(o) {
  const box = $('#ppBox'), err = m => { $('#ppErr').innerHTML = `<div class="error">${esc(m)}</div>`; };
  const body = extra => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: o.number, access: o.access, ...extra }) });
  if (o.payment.demo) {
    box.innerHTML = `<button class="btn block" id="ppDemo" style="background:#FFC439;color:#111">Pagar con PayPal (simulado en la demo)</button>`;
    $('#ppDemo').onclick = async () => { await api('/api/demo/paypal-paid', body()); markPaid(o); };
    return;
  }
  if (!o.payment.paypal_client_id && o.payment.paypal_me) {
    box.innerHTML = `<a class="btn block" target="_blank" rel="noopener" href="${esc(o.payment.paypal_me)}" style="background:#FFC439;border-color:#FFC439;color:#111">Pagar ${money(o.total)} con PayPal</a>
      <p class="muted" style="margin-top:10px">El monto ya viene cargado. En la nota pon "Pedido ${o.number}". Cuando lo recibamos, te confirmamos el pedido (también por email).</p>`;
    return;
  }
  if (!o.payment.paypal_client_id) { box.innerHTML = '<p class="muted">PayPal todavía no está configurado. Escríbenos por WhatsApp y te enviamos el enlace de pago.</p>'; return; }
  const render = () => window.paypal.Buttons({
    style: { layout: 'vertical', color: 'gold', shape: 'rect', label: 'pay' },
    createOrder: async () => (await api('/api/paypal/create', body())).id,
    onApprove: async data => {
      try { await api('/api/paypal/capture', body({ paypal_order_id: data.orderID })); markPaid(o); }
      catch (ex) { err(ex.message); }
    },
    onError: () => err('No se pudo completar el pago con PayPal. Prueba otra vez o escríbenos.'),
  }).render('#ppBox');
  if (window.paypal) return render();
  const sc = document.createElement('script');
  sc.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(o.payment.paypal_client_id)}&currency=${encodeURIComponent(o.currency)}&intent=capture&locale=es_ES`;
  sc.onload = render;
  sc.onerror = () => err('No se pudo cargar PayPal. Revisa tu conexión.');
  document.head.appendChild(sc);
}

function help() {
  const s = STORE.settings, pays = STORE.payments || [];
  app.innerHTML = T(`<div class="page"><h1>Envíos y pagos</h1>
    <h3>Envíos</h3><p>Enviamos a todo el país (${esc(s.shipping_days)}). Costo de envío: ${money(s.shipping_cost)}${Number(s.free_shipping_from) ? `, gratis en compras desde ${money(s.free_shipping_from)}` : ''}. Preparamos tu pedido cuando se acredita el pago.</p>
    <h3>Retiro</h3><p>${esc(s.pickup_address)}.</p>
    <h3>Pagos</h3><p>${pays.map(m => PAY_LABEL[m]).join(', ') || 'Escribinos para coordinar el pago'}.${Number(s.transfer_discount) ? ` Pagando por transferencia tenés un ${s.transfer_discount}% de descuento.` : ''}</p>
    <h3>Cambios y arrepentimiento</h3><p>Tenés 10 días corridos desde que recibís tu compra para arrepentirte. Usá el <a href="#/arrepentimiento" style="text-decoration:underline">botón de arrepentimiento</a> o mirá las <a href="#/devoluciones" style="text-decoration:underline">condiciones</a>.</p>
    <p style="margin-top:28px"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}">Escribinos</a></p></div>`,
  `<div class="page"><h1>Envíos y pagos</h1>
    <h3>Envíos</h3><p>Enviamos a toda España (${esc(s.shipping_days)}). Coste de envío: ${money(s.shipping_cost)}${Number(s.free_shipping_from) ? `, gratis en pedidos desde ${money(s.free_shipping_from)}` : ''}. Preparamos tu pedido cuando se confirma el pago.</p>
    <h3>Recogida</h3><p>${esc(s.pickup_address)}.</p>
    <h3>Pagos</h3><p>${pays.map(m => PAY_LABEL[m]).join(', ') || 'Escríbenos para coordinar el pago'}.${Number(s.transfer_discount) ? ` Pagando por transferencia tienes un ${s.transfer_discount}% de descuento.` : ''}</p>
    <h3>Cambios y devoluciones</h3><p>Tienes 14 días naturales desde que recibes tu pedido para devolverlo, sin dar explicaciones. Consulta las <a href="#/devoluciones" style="text-decoration:underline">condiciones de devolución</a>.</p>
    <p style="margin-top:28px"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}">Escríbenos</a></p></div>`);
}
// ---------- Cuidados ----------
function care() {
  document.title = 'Cuidados · Juana Love Macramé';
  const tips = [
    T('Lavar a mano con agua fría y jabón neutro.', 'Lavar a mano con agua fría y jabón neutro.'),
    T('No utilizar lavarropas ni secadora.', 'No utilizar lavadora ni secadora.'),
    'No frotar, retorcer ni centrifugar.',
    'Secar en posición horizontal y a la sombra.',
    'No utilizar blanqueadores ni planchar directamente.',
    'Guardar preferentemente doblada para evitar que se deforme.',
  ];
  app.innerHTML = `<section class="care">
    <div class="crumbs"><a href="#/">Inicio</a> · Cuidados</div>
    <h1>${T('Cuidá', 'Cuida')} tu prenda</h1>
    <p class="care-lead">Nuestras piezas están realizadas a mano con hilo de algodón, por eso requieren un cuidado especial para conservar su forma, textura y diseño.</p>
    <ol class="care-list">${tips.map((t, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${esc(t)}</li>`).join('')}</ol>
    <p class="care-end">Cada pieza lleva tiempo, dedicación y mucho amor. <em>${T('Cuidarla', 'Cuidarla')} es parte de hacer que te acompañe por mucho más tiempo.</em></p>
    <a class="btn" href="#/tienda">Ver la tienda</a>
  </section>`;
}

function about() {
  const s = STORE.settings;
  const img = s.about_image || PRODUCTS.flatMap(p => p.images)[0];
  const paras = String(s.about || '').split(/\n\s*\n/).map(t => t.trim()).filter(Boolean);
  app.innerHTML = `<section class="about">
    ${img ? `<div class="about-img"><img src="${esc(img)}" alt="Juana Love Macramé"></div>` : ''}
    <div class="about-text"><div class="crumbs"><a href="#/">Inicio</a> · Nosotras</div><h1>Nosotras</h1>
      ${paras.map((t, i) => `<p class="${i === 0 ? 'lead' : ''}">${esc(t).replace(/\n/g, '<br>')}</p>`).join('')}
      <div class="about-cta"><a class="btn" href="#/tienda">Ver la tienda</a>${s.whatsapp ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}?text=${encodeURIComponent('¡Hola! Quiero consultar por una prenda a medida 💛')}">Consultar a medida</a>` : ''}</div>
    </div></section>`;
}

// ---------- Páginas legales: cada región muestra las que pide su ley ----------
function legalData() {
  const L = STORE.legal || {}, s = STORE.settings, idName = T('CUIT', 'NIF');
  const blank = t => `<span class="blank">${t} (pendiente de completar)</span>`;
  return { holder: L.holder ? esc(L.holder) : blank('Nombre del titular'), nif: L.id ? esc(L.id) : blank(idName), idName, address: L.address ? esc(L.address) : blank('Domicilio'), email: esc(s.email), store: esc(s.store_name) };
}
function legalNotice() {
  const d = legalData();
  app.innerHTML = T(`<div class="page legal"><h1>Términos y datos del vendedor</h1>
    <p>Datos del titular de esta tienda, según la Ley 24.240 de Defensa del Consumidor:</p>
    <p>Titular: ${d.holder}<br>CUIT: ${d.nif}<br>Domicilio: ${d.address}<br>Email: ${d.email}</p>
    <h3>Objeto</h3><p>Esta web permite conocer y comprar las prendas de macramé de ${d.store}. Usarla implica aceptar estos términos.</p>
    <h3>Propiedad intelectual</h3><p>Los textos, fotos, diseños y la marca de esta web pertenecen a su titular. No se pueden reproducir sin autorización.</p>
    <h3>Defensa del consumidor</h3><p>Si tenés un reclamo, escribinos primero a ${d.email}. También podés hacer tu reclamo en <a href="https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario" target="_blank" rel="noopener" style="text-decoration:underline">Defensa del Consumidor</a>.</p>
    <h3>Ley aplicable</h3><p>Estos términos se rigen por las leyes de la República Argentina.</p></div>`,
  `<div class="page legal"><h1>Aviso legal</h1>
    <p>En cumplimiento de la Ley 34/2002 de Servicios de la Sociedad de la Información y de Comercio Electrónico (LSSI-CE), se informa de los datos del titular de esta tienda:</p>
    <p>Titular: ${d.holder}<br>NIF: ${d.nif}<br>Domicilio: ${d.address}<br>Email: ${d.email}</p>
    <h3>Objeto</h3><p>Esta web permite conocer y comprar las prendas de macramé de ${d.store}. El uso de la web implica la aceptación de este aviso legal.</p>
    <h3>Propiedad intelectual</h3><p>Los textos, fotografías, diseños y la marca de esta web pertenecen a su titular. No se pueden reproducir sin autorización.</p>
    <h3>Ley aplicable</h3><p>Este aviso se rige por la legislación española. Para cualquier conflicto, las partes se someten a los juzgados del domicilio del consumidor.</p></div>`);
}
function privacy() {
  const d = legalData();
  const ads = STORE.settings.meta_pixel_id || STORE.settings.ga4_id;
  const cookies = `<h3>Cookies y estadísticas</h3><p>Esta web guarda en tu navegador el carrito de compra, la región elegida, tus datos del último pedido y tus medidas (si usás el asistente de talles) para no pedírtelos otra vez. También contamos las visitas de forma anónima (página vista, desde dónde llegás, país y tipo de dispositivo), sin guardar tu nombre, email ni IP.</p>${ads ? `<p>Solo si lo aceptás, usamos cookies de ${[STORE.settings.meta_pixel_id && 'Meta (píxel de Instagram/Facebook)', STORE.settings.ga4_id && 'Google Analytics'].filter(Boolean).join(' y ')} para medir las visitas y mostrarte publicidad. <a href="javascript:cookieSettings()" style="text-decoration:underline">Cambiar mi elección</a>.</p>` : ''}`;
  app.innerHTML = T(`<div class="page legal"><h1>Privacidad</h1>
    <h3>Responsable</h3><p>${d.holder} · CUIT ${d.nif} · ${d.address} · ${d.email}</p>
    <h3>Qué datos usamos y para qué</h3><p>Los datos que nos das al comprar (nombre, email, teléfono, dirección y, si lo indicás, DNI) se usan solo para gestionar tu pedido, el envío, el cobro y la atención posventa.</p>
    <h3>Novedades y promociones</h3><p>Solo si marcás la casilla al comprar, usamos tu email y tu teléfono para mandarte novedades y promos. Podés darte de baja cuando quieras respondiendo cualquier mensaje o escribiendo a ${d.email}.</p>
    <h3>Con quién los compartimos</h3><p>Con la empresa de envíos y, si pagás con Mercado Pago, con Mercado Pago para procesar el pago. No vendemos tus datos ni los usamos para publicidad.</p>
    <h3>Tus derechos</h3><p>Podés pedir acceso, rectificación o supresión de tus datos escribiendo a ${d.email} (Ley 25.326). La Agencia de Acceso a la Información Pública es el órgano de control y atiende reclamos por incumplimiento.</p>
    ${cookies}</div>`,
  `<div class="page legal"><h1>Privacidad</h1>
    <h3>Responsable</h3><p>${d.holder} · NIF ${d.nif} · ${d.address} · ${d.email}</p>
    <h3>Qué datos tratamos y para qué</h3><p>Los datos que nos das al comprar (nombre, email, teléfono, dirección y, si lo indicas, DNI/NIE) se usan solo para gestionar tu pedido, el envío, el cobro y la atención posventa.</p>
    <h3>Base legal</h3><p>La ejecución del contrato de compraventa y el cumplimiento de obligaciones legales (por ejemplo, fiscales). Para enviarte novedades y promociones, tu consentimiento: solo si marcas la casilla al comprar. Puedes retirarlo cuando quieras respondiendo cualquier mensaje o escribiendo a ${d.email}.</p>
    <h3>Con quién los compartimos</h3><p>Con la empresa de transporte para el envío y, si pagas con PayPal, con PayPal para procesar el pago. No vendemos tus datos ni los usamos para publicidad.</p>
    <h3>Cuánto tiempo</h3><p>Durante el tiempo necesario para gestionar el pedido y los plazos que exige la ley.</p>
    <h3>Tus derechos</h3><p>Puedes pedir acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a ${d.email}. También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>
    ${cookies}</div>`);
}
function returnsPolicy() {
  const d = legalData(), s = STORE.settings;
  const handmade = `<h3>Prendas hechas a mano</h3><p>Cada pieza se teje a mano, así que puede haber pequeñas diferencias con las fotos. No se consideran defectos.</p>`;
  app.innerHTML = T(`<div class="page legal"><h1>Condiciones y devoluciones</h1>
    <h3>Precios</h3><p>Los precios publicados son finales. El costo de envío se muestra antes de confirmar la compra.</p>
    <h3>Envíos</h3><p>Enviamos a todo el país en ${esc(s.shipping_days)} desde que se acredita el pago. También podés retirar en persona.</p>
    <h3>Derecho de arrepentimiento</h3><p>Tenés 10 días corridos desde que recibís el producto para arrepentirte de la compra, sin dar motivos (art. 34 de la Ley 24.240). Podés hacerlo con el <a href="#/arrepentimiento" style="text-decoration:underline">botón de arrepentimiento</a>, por email a ${d.email} o por WhatsApp. La prenda tiene que estar sin uso. Los gastos de devolución corren por nuestra cuenta.</p>
    <h3>Reembolso</h3><p>Te devolvemos el total por el mismo medio de pago que usaste.</p>
    ${handmade}
    <h3>Garantía</h3><p>Si tu prenda llega con un defecto, escribinos y lo solucionamos con un cambio o la devolución del dinero.</p></div>`,
  `<div class="page legal"><h1>Condiciones y devoluciones</h1>
    <h3>Precios</h3><p>Todos los precios incluyen IVA. Los gastos de envío se indican antes de confirmar el pedido.</p>
    <h3>Envíos</h3><p>Enviamos a toda España en ${esc(s.shipping_days)} desde la confirmación del pago. También puedes recoger tu pedido en persona.</p>
    <h3>Derecho de desistimiento</h3><p>Tienes 14 días naturales desde que recibes el pedido para devolverlo sin dar explicaciones. Escríbenos a ${d.email} o por WhatsApp indicando tu número de pedido. La prenda debe estar sin usar y en buen estado. Los gastos de devolución corren por tu cuenta, salvo que la prenda llegue defectuosa.</p>
    <h3>Reembolso</h3><p>Te devolvemos el importe, incluido el envío original estándar, en un máximo de 14 días desde que nos comunicas la devolución, por el mismo medio de pago que usaste. Podemos esperar a recibir la prenda antes de reembolsar.</p>
    ${handmade.replace('</p>', ' Las prendas hechas por encargo, a tu medida, no tienen derecho de desistimiento.</p>')}
    <h3>Garantía</h3><p>Si tu prenda llega con un defecto, escríbenos y lo solucionamos con un cambio o un reembolso.</p></div>`);
}
// Botón de arrepentimiento (obligatorio en Argentina, Res. 424/2020)
function regret() {
  if (REGION !== 'ar') return returnsPolicy();
  const s = STORE.settings;
  app.innerHTML = `<div class="page"><h1>Botón de arrepentimiento</h1>
    <p>Si te arrepentiste de tu compra, completá estos datos. Tenés 10 días corridos desde que recibiste el producto. Te respondemos dentro de las 24 horas con el número de trámite.</p>
    <form id="rgForm" class="checkout" style="display:block;padding:0;margin-top:20px" novalidate><div class="fields">
      <div class="field"><label>Número de pedido *</label><input name="n" inputmode="numeric" required></div>
      <div class="field"><label>Nombre y apellido *</label><input name="name" required></div>
      <div class="field full"><label>Email *</label><input name="email" type="email" required></div>
      <div class="field full"><label>Comentario (opcional)</label><textarea name="c" rows="2"></textarea></div>
    </div><div id="rgErr"></div>
    <button class="btn" style="margin-top:16px">Enviar por WhatsApp</button>
    <a class="btn ghost" id="rgMail" style="margin-top:16px">Enviar por email</a></form></div>`;
  const msg = () => { const d = Object.fromEntries(new FormData($('#rgForm'))); return d.n && d.name && d.email ? `Botón de arrepentimiento: quiero arrepentirme de la compra #${d.n}. Nombre: ${d.name}. Email: ${d.email}.${d.c ? ' Comentario: ' + d.c : ''}` : null; };
  const need = () => { $('#rgErr').innerHTML = '<div class="error">Completá número de pedido, nombre y email.</div>'; };
  $('#rgForm').onsubmit = e => { e.preventDefault(); const m = msg(); if (!m) return need(); open(`https://wa.me/${s.whatsapp}?text=${encodeURIComponent(m)}`, '_blank', 'noopener'); };
  $('#rgMail').onclick = () => { const m = msg(); if (!m) return need(); location.href = `mailto:${s.email}?subject=${encodeURIComponent('Botón de arrepentimiento')}&body=${encodeURIComponent(m)}`; };
}
function notFound() { app.innerHTML = `<div class="done"><h1>No encontrado</h1><p style="margin:20px 0">Esta página no existe.</p><a class="btn" href="#/">Volver al inicio</a></div>`; }

// ---------- Menú y categorías ----------
const topCats = () => STORE.categories.filter(c => !c.parent_id);
const childCats = id => STORE.categories.filter(c => c.parent_id === id);
const inCat = (p, c) => p.category_slug === c.slug || p.category_parent_slug === c.slug;
const hasSale = () => PRODUCTS.some(p => p.compare_price > p.price || p.promo);
const giftOn = () => (STORE.settings.gift_amounts || []).length > 0;
const NEW_IN = 12; // New In: los últimos productos cargados
function menuLinks() {
  const l = [['#/tienda/new-in', 'New In']];
  for (const c of topCats()) l.push(['#/tienda/' + c.slug, c.name, childCats(c.id)]);
  if (giftOn()) l.push(['#/gift-card', 'Gift Card']);
  if (hasSale()) l.push(['#/tienda/sale', 'Sale']);
  return l;
}
function buildMenu() {
  const r = REGION, ig = $('#igLink').href;
  const links = menuLinks();
  $('#mobileNav').innerHTML = `
    <div class="mn-head"><span class="mn-title">Menú</span><button class="hlink" onclick="closeCart()">Cerrar</button></div>
    <nav class="mn-main">${links.map(([h, n, kids]) => kids && kids.length
      ? `<details class="mn-group"><summary>${esc(n)}<span class="mn-plus" aria-hidden="true"></span></summary>
          <div class="mn-sub"><a href="${esc(h)}">${T('Ver toda la colección', 'Ver toda la colección')}</a>${kids.map(k => `<a href="#/tienda/${esc(k.slug)}">${esc(k.name)}</a>`).join('')}</div></details>`
      : `<a href="${esc(h)}">${esc(n)}</a>`).join('')}
      <a href="#/tienda" class="mn-all">${T('Ver toda la tienda', 'Ver toda la tienda')}</a></nav>
    <div class="mn-foot">
      <a href="#/ayuda">${T('Envíos y pagos', 'Envíos y pagos')}</a><a href="#/cuidados">Cuidados</a><a href="#/nosotras">Nosotras</a>
      <a href="${esc(ig)}" target="_blank" rel="noopener">Instagram</a>
      ${regionCodes().length > 1 ? `<a href="#" onclick="changeRegion();return false">${r === 'ar' ? 'Argentina · cambiar' : 'Europa · cambiar'}</a>` : ''}
    </div>`;
  $('#mobileNav').querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', () => closeCart()));
  $('#fCats').innerHTML = links.map(([h, n]) => `<a href="${esc(h)}">${esc(n)}</a>`).join('');
}

// En el inicio el encabezado es transparente sobre la foto, y se vuelve sólido al bajar
function headerClear() {
  const h = $('.header');
  document.documentElement.style.setProperty('--hh', h.offsetHeight + 'px');
  const panels = document.querySelector('.panels');
  const limit = panels ? panels.offsetTop + panels.offsetHeight - h.offsetHeight - 40 : 0;
  h.classList.toggle('clear', document.body.classList.contains('home') && !$('#searchBar').classList.contains('show') && scrollY < limit);
}
addEventListener('scroll', headerClear, { passive: true });
addEventListener('resize', headerClear);

// ---------- Router ----------
// ---------- Estadísticas propias + píxel de Meta / Google Analytics ----------
// Las propias son anónimas (no guardan nombre, email ni IP) y viven solo durante la visita.
// El píxel de Meta y Google Analytics se cargan solo si la persona acepta las cookies.
const TRACK_OFF = /bot|crawl|spider|slurp|lighthouse|headless/i.test(navigator.userAgent) && !localStorage.getItem('jl_t_force');
function detectSource() {
  const map = [[/insta|^ig$/, 'Instagram'], [/facebook|^fb$|^meta$/, 'Facebook'], [/google/, 'Google'], [/tiktok/, 'TikTok'], [/whatsapp|^wa(\.me)?$/, 'WhatsApp'], [/pinterest/, 'Pinterest'], [/youtube/, 'YouTube'], [/bing/, 'Bing'], [/mail|newsletter/, 'Email']];
  const pick = t => (map.find(([r]) => r.test(t)) || [0, 'Otros'])[1];
  const u = (new URLSearchParams(location.search).get('utm_source') || '').toLowerCase().trim();
  if (u) return pick(u);
  const ua = navigator.userAgent;
  if (/Instagram/i.test(ua)) return 'Instagram'; // navegador de la app de Instagram
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/TikTok|musical_ly|Bytedance/i.test(ua)) return 'TikTok';
  let h = ''; try { h = new URL(document.referrer).hostname.toLowerCase().replace(/^(www|l|lm|m)\./, ''); } catch {}
  if (!h || h === location.hostname.replace(/^www\./, '')) return 'Directo';
  return pick(h);
}
// Canal para comparar Meta y Google: anuncio (utm_medium pago o gclid) u orgánico
function detectPaid() {
  const q = new URLSearchParams(location.search);
  return /^(cpc|ppc|paid|paid_?social|ads?|cpm|display|anuncio)$/i.test((q.get('utm_medium') || '').trim()) || ['gclid', 'gbraid', 'wbraid', 'gad_source'].some(k => q.has(k));
}
const channelOf = (src, paid) => src === 'Instagram' || src === 'Facebook' ? (paid ? 'meta_ads' : 'meta_org') : src === 'Google' ? (paid ? 'google_ads' : 'google_org') : 'otros';
const device = () => /iPad|Tablet/i.test(navigator.userAgent) ? 'Tablet' : /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Celular' : 'Computadora';
let SESS = null;
try { SESS = JSON.parse(sessionStorage.getItem('jl_sess') || 'null'); } catch {}
if (!SESS) { const paid = detectPaid(); let src = detectSource(); if (['gclid', 'gbraid', 'wbraid', 'gad_source'].some(k => new URLSearchParams(location.search).has(k))) src = 'Google'; SESS = { id: Math.random().toString(36).slice(2) + Date.now().toString(36), src, pv: 0, flags: {}, ch: channelOf(src, paid) }; }
if (!SESS.ch) SESS.ch = channelOf(SESS.src, false);
const saveSess = () => { try { sessionStorage.setItem('jl_sess', JSON.stringify(SESS)); } catch {} };
function track(e, data = {}) {
  if (TRACK_OFF) return;
  if (e === 'add') { data.first = SESS.flags.add ? 0 : 1; SESS.flags.add = 1; saveSess(); }
  const body = JSON.stringify({ e, ch: SESS.ch, ...data });
  try { if (navigator.sendBeacon && navigator.sendBeacon('/api/t', new Blob([body], { type: 'application/json' }))) return; } catch {}
  fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
let lastPath = null;
function pageView(h) {
  const path = '/' + h.split('/').filter(Boolean).join('/');
  if (path === lastPath) return; lastPath = path;
  let ret = 0; try { if (consentOk()) { ret = localStorage.getItem('jl_seen') ? 1 : 0; localStorage.setItem('jl_seen', '1'); } } catch {}
  if (window.dataLayer) dataLayer.push({ event: 'jl_page_view', page_path: path, page_location: location.href, page_title: document.title });
  track('pv', { path, first: SESS.pv === 0 ? 1 : 0, src: SESS.src, dev: device(), region: REGION, ret: SESS.pv === 0 ? ret : 0 });
  SESS.pv++; if (SESS.pv === 2) track('engaged'); saveSess();
  if (window.fbq) fbq('track', 'PageView');
  if (window.gtag) gtag('event', 'page_view', { page_path: path, page_location: location.href });
}
// Tiempo de permanencia: se suma el tiempo con la pestaña visible
let visibleSince = Date.now();
function flushTime() { const sec = (Date.now() - visibleSince) / 1000; visibleSince = Date.now(); if (sec >= 1) track('time', { sec }); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushTime(); else visibleSince = Date.now(); });
window.addEventListener('pagehide', flushTime);

const consentOk = () => { try { return localStorage.getItem('jl_consent') === 'si'; } catch { return false; } };
function loadAdTags() {
  const s = STORE.settings;
  if (s.meta_pixel_id && !window.fbq) {
    !function (f, b, e, v, n, t, x) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; x = b.getElementsByTagName(e)[0]; x.parentNode.insertBefore(t, x); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', s.meta_pixel_id); fbq('track', 'PageView');
  }
  if (s.ga4_id && !window.__jlGa4) { // GA4 directo (si además está en Tag Manager, dejá este campo vacío para no contar doble)
    window.__jlGa4 = true;
    const t = document.createElement('script'); t.async = true; t.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(s.ga4_id); document.head.appendChild(t);
    window.dataLayer = window.dataLayer || []; if (!window.gtag) { window.gtag = function () { dataLayer.push(arguments); }; gtag('js', new Date()); }
    gtag('config', s.ga4_id);
  }
}
// Eventos para Meta y Google (solo si se cargaron)
function adEvent(ev, x, qty = 1) {
  const cur = STORE.currency || (REGION === 'ar' ? 'ARS' : 'EUR');
  if (ev === 'ViewContent' || ev === 'AddToCart') {
    const d = { content_ids: [String(x.id)], content_name: x.name, content_type: 'product', value: x.price * qty, currency: cur };
    if (window.fbq) fbq('track', ev, d);
    if (window.gtag) gtag('event', ev === 'AddToCart' ? 'add_to_cart' : 'view_item', { currency: cur, value: d.value, items: [{ item_id: String(x.id), item_name: x.name, price: x.price, quantity: qty }] });
  } else if (ev === 'InitiateCheckout') {
    const v = cartSubtotal();
    if (window.fbq) fbq('track', ev, { value: v, currency: cur, num_items: cart.reduce((a, i) => a + i.qty, 0) });
    if (window.gtag) gtag('event', 'begin_checkout', { currency: cur, value: v });
  } else if (ev === 'Purchase' && x) {
    if (window.fbq) fbq('track', 'Purchase', { value: x.total, currency: x.currency, content_ids: (x.items || []).map(i => String(i.product_id)), content_type: 'product' });
    if (window.gtag) gtag('event', 'purchase', { transaction_id: String(x.number), value: x.total, currency: x.currency });
  }
}
// Netlify a veces inyecta un cartel "Powered by Netlify" (iframe) que tapa el botón de WhatsApp: se quita
(function hideNetlifyBadge() {
  const kill = () => document.querySelectorAll('#nl-badge-frame, iframe[id^="nl-badge"], .nl-wrap').forEach(e => e.remove());
  kill();
  try { new MutationObserver(kill).observe(document.documentElement, { childList: true, subtree: true }); } catch {}
})();
const HAS_GTM = () => !!document.querySelector('script[src*="googletagmanager.com/gtm.js"]');
// Modo de consentimiento de Google: Tag Manager solo mide/guarda cookies si la clienta aceptó
function googleConsent(ok) {
  if (!window.gtag) return;
  const v = ok ? 'granted' : 'denied';
  gtag('consent', 'update', { ad_storage: v, ad_user_data: v, ad_personalization: v, analytics_storage: v });
  if (ok && window.dataLayer) dataLayer.push({ event: 'jl_consent_granted' });
}
function consentBanner() {
  const s = STORE.settings;
  if (!s.meta_pixel_id && !s.ga4_id && !HAS_GTM()) return; // sin herramientas de terceros no hace falta preguntar
  let c = null; try { c = localStorage.getItem('jl_consent'); } catch {}
  if (c === 'si') return loadAdTags();
  if (c === 'no' || $('#cookieBar')) return;
  const bar = document.createElement('div'); bar.id = 'cookieBar'; bar.className = 'cookie-bar';
  const who = [s.meta_pixel_id && 'Meta', (s.ga4_id || HAS_GTM()) && 'Google'].filter(Boolean).join(' y ');
  bar.innerHTML = `<p>Usamos cookies propias y de terceros (${who}) para medir las visitas y mostrarte publicidad que te interese. <a href="#/privacidad">${T('Más info', 'Más información')}</a></p>
    <div><button class="btn ghost" data-c="no">${T('Rechazar', 'Rechazar')}</button><button class="btn" data-c="si">${T('Aceptar', 'Aceptar')}</button></div>`;
  bar.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { try { localStorage.setItem('jl_consent', b.dataset.c); } catch {} bar.remove(); track('consent', { v: b.dataset.c }); googleConsent(b.dataset.c === 'si'); if (b.dataset.c === 'si') loadAdTags(); });
  document.body.appendChild(bar);
}
window.cookieSettings = () => { try { localStorage.removeItem('jl_consent'); } catch {} googleConsent(false); consentBanner(); };

function route() {
  window.onCartChange = null;
  const h = (location.hash || '#/').slice(1).split('?')[0];
  pageView(h);
  const parts = h.split('/').filter(Boolean);
  document.title = 'Juana Love Macramé';
  document.querySelectorAll('#mobileNav .mn-main a').forEach(a => a.classList.toggle('active', (location.hash.split('?')[0] || '#/') === a.getAttribute('href')));
  closeSearch();
  window.scrollTo(0, 0);
  closeCart();
  document.body.classList.toggle('home', !parts.length);
  headerClear();
  if (!parts.length) return home();
  if (parts[0] === 'tienda') return catalog(parts[1]);
  if (parts[0] === 'producto') return product(decodeURIComponent(parts[1] || ''));
  if (parts[0] === 'checkout') return checkout();
  if (parts[0] === 'gift-card') return giftCard();
  if (parts[0] === 'gracias') return thanks();
  if (parts[0] === 'ayuda') return help();
  if (parts[0] === 'nosotras') return about();
  if (parts[0] === 'cuidados') return care();
  if (parts[0] === 'aviso-legal') return legalNotice();
  if (parts[0] === 'privacidad') return privacy();
  if (parts[0] === 'devoluciones') return returnsPolicy();
  if (parts[0] === 'arrepentimiento') return regret();
  notFound();
}
window.addEventListener('hashchange', route);

// ---------- Región ----------
// Adapta productos y configuración a la región: precio, stock y medios de pago de Argentina o de Europa
function localize(list) {
  const a = REGION === 'ar';
  return list.filter(p => p['sells_' + REGION]).map(p => ({
    ...p,
    price: a ? p.promo_price_ar ?? p.price_ar : p.promo_price_eu ?? p.price,
    // con % de descuento, el precio original queda tachado
    compare_price: (p['promo_' + REGION] || {}).type === 'pct' ? Math.max(Number(a ? p.compare_price_ar : p.compare_price) || 0, a ? p.price_ar : p.price) : (a ? p.compare_price_ar : p.compare_price),
    promo: p['promo_' + REGION] || null,
    stock: a ? p.stock_ar : p.stock,
    variants: p.variants.map(v => ({ name: v.name, color: v.color || '', size: v.size ?? (v.color ? '' : v.name), stock: a ? v.stock_ar : v.stock })),
    available: p['available_' + REGION],
  }));
}
function regionCodes() { return Object.keys(STORE.regions || {}); }
function guessRegion() {
  try { if (/^America\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return 'ar'; } catch {}
  return /-AR\b/i.test(navigator.language || '') ? 'ar' : 'eu';
}
function pickRegion(force) {
  const codes = regionCodes();
  if (codes.length < 2 && !force) return Promise.resolve(codes[0] || 'eu');
  return new Promise(resolve => {
    const sug = REGION || guessRegion();
    const el = document.createElement('div');
    el.className = 'regionpick'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Elegí tu región');
    const opt = (r, code, title, sub) => codes.includes(r) ? `<button class="rp-opt ${r === sug ? 'suggested' : ''}" data-r="${r}"><span class="rp-code">${code}</span><span><b>${title}</b><small>${sub}</small></span><span class="rp-arrow">→</span></button>` : '';
    el.innerHTML = `<div class="rp-card">
      <div class="rp-logo">Juana Love<span>macrame</span></div>
      <h2>¿Desde dónde comprás?</h2><p class="rp-sub">Así te mostramos precios, envíos y medios de pago.</p>
      <div class="rp-opts">
        ${opt('ar', 'AR', 'Argentina', 'Precios en pesos · Envíos a todo el país')}
        ${opt('eu', 'EU', 'Europa', 'Precios en euros · Envíos en España')}
      </div>
      <p class="rp-note">Podés cambiarlo cuando quieras desde arriba.</p></div>`;
    document.body.appendChild(el);
    (el.querySelector('.suggested') || el.querySelector('.rp-opt')).focus();
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      el.classList.add('out'); setTimeout(() => el.remove(), 420);
      resolve(b.dataset.r);
    });
  });
}
function applyRegion(r) {
  if (!regionCodes().includes(r)) r = regionCodes()[0] || 'eu';
  REGION = r;
  try { localStorage.setItem('jl_region', r); } catch {}
  const R = STORE.regions[r] || {};
  STORE.settings = { ...BASE_SETTINGS, ...R };
  STORE.payments = R.payments || [];
  STORE.legal = R.legal || {};
  document.documentElement.lang = R.locale || 'es';
  try { MONEY = new Intl.NumberFormat(R.locale || 'es-ES', { style: 'currency', currency: R.currency || 'EUR' }); } catch {}
  PRODUCTS = localize(RAW_PRODUCTS);
  // el carrito es de una sola región (los precios cambian)
  let cartRegion = null; try { cartRegion = localStorage.getItem('jl_cart_region'); } catch {}
  if (cartRegion && cartRegion !== r) cart = [];
  try { localStorage.setItem('jl_cart_region', r); } catch {}
  const giftOk = STORE.settings.gift_amounts || [];
  cart = cart.filter(i => i.gift ? giftOk.includes(i.price) : PRODUCTS.some(p => p.id === i.product_id)).map(i => { if (i.gift) return i; const p = PRODUCTS.find(p => p.id === i.product_id); if (i.custom) return { ...i, price: p.price, mto_days: p.mto_days || '' }; const stock = stockFor(p, i.variant);
    return { ...i, price: p.price, stock, mto: !!p.made_to_order, mto_days: p.mto_days || '', max: p.made_to_order || stock == null ? 20 : stock }; });
  localStorage.setItem('jl_cart', JSON.stringify(cart));
  const s = STORE.settings;
  $('#announce').textContent = s.announcement || '';
  $('#regionBtn').innerHTML = regionCodes().length > 1 ? `<span class="rb-code">${r === 'ar' ? 'AR' : 'EU'}</span><span class="hide-sm">${r === 'ar' ? 'Argentina' : 'Europa'}</span>` : '';
  $('#arrepLink').innerHTML = r === 'ar' ? ' · <a href="#/arrepentimiento">Botón de arrepentimiento</a>' : '';
  $('#fWa').innerHTML = s.whatsapp ? `<a href="https://wa.me/${esc(s.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : '';
  buildMenu();
  // Botón flotante de WhatsApp para consultas (número de la región)
  const wa = $('#waFloat');
  if (s.whatsapp) { wa.href = `https://wa.me/${encodeURIComponent(s.whatsapp)}?text=${encodeURIComponent(T('¡Hola! Quiero hacer una consulta 💛', '¡Hola! Quiero hacer una consulta 💛'))}`; wa.hidden = false; $('.wa-tip').textContent = T('Consultanos', 'Consúltanos'); }
  else wa.hidden = true;
  renderCart();
}
window.changeRegion = async () => {
  closeCart();
  const r = await pickRegion(true);
  if (r === REGION) return;
  applyRegion(r);
  if (/^#\/(gracias|producto)/.test(location.hash)) location.hash = '#/tienda'; else route();
  toast(r === 'ar' ? 'Mostrando precios para Argentina' : 'Mostrando precios para Europa');
};
$('#regionBtn').onclick = () => changeRegion();

(async function init() {
  try {
    [STORE, RAW_PRODUCTS] = await Promise.all([api('/api/store'), api('/api/products')]);
  } catch { app.innerHTML = '<div class="empty">No pudimos cargar la tienda. Probá de nuevo en un rato.</div>'; return; }
  BASE_SETTINGS = STORE.settings;
  const s = BASE_SETTINGS;
  const ig = 'https://instagram.com/' + (s.instagram || '').replace('@', '');
  $('#igLink').href = ig; $('#fIg').href = ig; $('#fIg').textContent = '@' + (s.instagram || '').replace('@', '');
  $('#fEmail').textContent = s.email || '';
  $('#year').textContent = new Date().getFullYear();
  // ?r=ar o ?r=eu en el link (por ejemplo, desde Instagram) elige la región directo
  let r = new URLSearchParams(location.search).get('r');
  if (!regionCodes().includes(r)) { try { r = localStorage.getItem('jl_region'); } catch { r = null; } }
  const first = !regionCodes().includes(r);
  if (first) {
    applyRegion(guessRegion()); route(); // la página se arma detrás del selector (y la animación arranca)
    r = await pickRegion();
  }
  applyRegion(r);
  consentBanner();
  if (new URLSearchParams(location.search).has('mp') || new URLSearchParams(location.search).has('pagar')) { if (await mpReturn()) return; }
  if (new URLSearchParams(location.search).has('medidas')) { await measuresLink(); return; }
  route();
})();
