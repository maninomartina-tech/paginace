// Tienda Juana Love — frontend
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
let STORE = { settings: {}, categories: [] };
let PRODUCTS = [];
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
function saveCart() { localStorage.setItem('jl_cart', JSON.stringify(cart)); renderCart(); }
function addToCart(p, variant, qty = 1) {
  if (p.variants.length && !variant) return toast('Elegí un talle');
  const v = p.variants.find(x => x.name === variant);
  const max = v ? (v.stock == null ? 20 : v.stock) : (p.stock == null ? 20 : p.stock);
  const ex = cart.find(i => i.product_id === p.id && i.variant === (variant || ''));
  const current = ex ? ex.qty : 0;
  if (current + qty > max) return toast('No hay más stock de ese talle');
  if (ex) ex.qty += qty;
  else cart.push({ product_id: p.id, slug: p.slug, name: p.name, price: p.price, image: p.images[0] || '', variant: variant || '', qty, max });
  saveCart(); openCart();
}
const cartSubtotal = () => cart.reduce((a, i) => a + i.price * i.qty, 0);

function renderCart() {
  $('#cartCount').textContent = cart.reduce((a, i) => a + i.qty, 0);
  const s = STORE.settings;
  if (!cart.length) {
    $('#cartItems').innerHTML = `<div class="empty">Tu bolsa está vacía.</div>`;
    $('#cartFoot').innerHTML = `<a href="#/tienda" class="btn block" onclick="closeCart()">Ver la tienda</a>`;
    return;
  }
  $('#cartItems').innerHTML = cart.map((i, idx) => `
    <div class="citem">
      <a href="#/producto/${esc(i.slug)}" onclick="closeCart()"><img src="${esc(i.image)}" alt=""></a>
      <div><div>${esc(i.name)}</div>${i.variant ? `<div class="var">Talle: ${esc(i.variant)}</div>` : ''}
        <div class="qty"><button onclick="chQty(${idx},-1)" aria-label="Restar">−</button><span>${i.qty}</span><button onclick="chQty(${idx},1)" aria-label="Sumar">+</button></div></div>
      <div class="right"><span class="price">${money(i.price * i.qty)}</span><button class="remove" onclick="chQty(${idx},-999)">Quitar</button></div>
    </div>`).join('');
  const sub = cartSubtotal(), free = Number(s.free_shipping_from || 0);
  const missing = free && sub < free ? `<p class="muted" style="margin-bottom:10px">Te faltan ${money(free - sub)} para el envío gratis.</p>` : (free ? `<p style="margin-bottom:10px;color:var(--oliva)">¡Tenés envío gratis!</p>` : '');
  $('#cartFoot').innerHTML = `${missing}
    <div class="row"><span>Envío</span><span class="muted">Se calcula en el checkout</span></div>
    <div class="row total"><span>Subtotal</span><span class="price">${money(sub)}</span></div>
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
window.closeCart = function () { $('#drawer').classList.remove('show'); $('#mobileNav').classList.remove('show'); $('#overlay').classList.remove('show'); };
$('#cartBtn').onclick = openCart;
$('#closeCart').onclick = closeCart;
$('#overlay').onclick = closeCart;
$('#menuBtn').onclick = () => { $('#mobileNav').classList.add('show'); $('#overlay').classList.add('show'); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCart(); document.querySelector('.lightbox')?.remove(); } });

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
  const quick = out ? '' : (p.variants.length
    ? `<div class="quick">${p.variants.map(v => `<button ${v.stock === 0 ? 'disabled' : ''} onclick="event.preventDefault();quickAdd(${p.id},'${esc(v.name).replace(/'/g, "\\'")}')">${esc(v.name)}</button>`).join('')}</div>`
    : `<div class="quick"><button onclick="event.preventDefault();quickAdd(${p.id})">Agregar rápido</button></div>`);
  return `<a class="card" href="#/producto/${esc(p.slug)}">
    <div class="card-img">
      ${out ? '<span class="badge out">Sin stock</span>' : sale ? '<span class="badge">Sale</span>' : ''}
      <img src="${esc(p.images[0] || '/img/logo.png')}" alt="${esc(p.name)}" loading="lazy">
      ${p.images[1] ? `<img class="alt" src="${esc(p.images[1])}" alt="" loading="lazy">` : ''}
      ${quick}
    </div>
    <div class="card-info"><span class="name">${esc(p.name)}</span>${priceHtml(p)}</div>
  </a>`;
}
window.quickAdd = (id, variant) => {
  const p = PRODUCTS.find(x => x.id === id);
  if (p) addToCart(p, variant || '', 1);
};

// ---------- Páginas ----------
function home() {
  const s = STORE.settings;
  const featured = PRODUCTS.slice(0, 8);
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
    <div class="section-head"><h2>Nuevos ingresos</h2><a href="#/tienda">Ver todo</a></div>
    <section class="grid">${featured.map(card).join('') || '<div class="empty">Pronto vas a ver productos acá.</div>'}</section>
    ${cats.length === 2 ? `<section class="split" style="margin-top:40px">${cats.map(c => {
      const p = PRODUCTS.find(p => p.category_slug === c.slug);
      return `<a href="#/tienda/${esc(c.slug)}"><img src="${esc(p.images[0])}" alt="" loading="lazy"><span>${esc(c.name)}</span></a>`;
    }).join('')}</section>` : ''}
    <section class="manifesto"><p>Cada pieza se anuda <em>a mano</em>, nudo por nudo, en hilos de algodón y colores de la tierra.</p></section>
    <section class="perks">
      <div><b>Envíos a todo el país</b>${Number(s.free_shipping_from) ? `Gratis desde ${money(s.free_shipping_from)}` : 'Despachamos en 48 hs hábiles'}</div>
      <div><b>${Number(s.transfer_discount) ? s.transfer_discount + '% off' : 'Transferencia'}</b>${Number(s.transfer_discount) ? 'Pagando por transferencia' : 'Pagá como prefieras'}</div>
      <div><b>Hecho a mano</b>Piezas únicas tejidas en Argentina</div>
    </section>`;
  introAnim(s.intro_style || 'tejido');
}

function introAnim(style) {
  let seen = false;
  try { seen = sessionStorage.getItem('jl_intro') === '1'; } catch {}
  if (seen || style === 'ninguna' || matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('.sand')) return;
  (style === 'arena' ? sandIntro : weaveIntro)();
}

// ---------- Intro de tejido: una red de macramé se teje nudo a nudo; al deslizar, se desteje y los hilos caen ----------
function weaveIntro() {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas');
  cv.className = 'sand'; cv.width = W * dpr; cv.height = H * dpr;
  cv.setAttribute('aria-label', 'Deslizá para entrar');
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
        ctx.fillText('DESLIZÁ PARA DESTEJER ↓', W / 2, H - 34);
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
  cv.setAttribute('aria-label', 'Deslizá para entrar');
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
    t.fillText('DESLIZÁ PARA DESCUBRIR', W / 2, H - 46);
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
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const sort = params.get('orden') || 'destacados';
  const q = (params.get('q') || '').toLowerCase();
  const onlySale = catSlug === 'sale';
  let list = PRODUCTS.filter(p => (!cat || p.category_slug === cat.slug) && (!onlySale || (p.compare_price > p.price)) && (!q || p.name.toLowerCase().includes(q)));
  if (sort === 'menor') list.sort((a, b) => a.price - b.price);
  if (sort === 'mayor') list.sort((a, b) => b.price - a.price);
  if (sort === 'nuevos') list.sort((a, b) => b.id - a.id);
  const title = onlySale ? 'Sale' : cat ? cat.name : 'Tienda';
  const base = '#/tienda' + (catSlug ? '/' + catSlug : '');
  app.innerHTML = `
    <div class="catalog-top"><div class="crumbs"><a href="#/">Inicio</a> · <a href="#/tienda">Tienda</a>${cat ? ' · ' + esc(cat.name) : ''}</div>
      <h1>${esc(title)}</h1></div>
    <div class="toolbar">
      <div class="chips">
        <a class="chip ${!catSlug ? 'active' : ''}" href="#/tienda">Todo</a>
        ${STORE.categories.map(c => `<a class="chip ${c.slug === catSlug ? 'active' : ''}" href="#/tienda/${esc(c.slug)}">${esc(c.name)}</a>`).join('')}
        ${PRODUCTS.some(p => p.compare_price > p.price) ? `<a class="chip ${onlySale ? 'active' : ''}" href="#/tienda/sale">Sale</a>` : ''}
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
    ${list.length ? '' : '<div class="empty">No encontramos productos.</div>'}`;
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
  if (!p) { try { p = await api('/api/products/' + encodeURIComponent(slug)); } catch { return notFound(); } }
  const s = STORE.settings;
  const disc = Number(s.transfer_discount || 0);
  let variant = p.variants.length === 1 && p.variants[0].stock !== 0 ? p.variants[0].name : '';
  let qty = 1;
  const related = PRODUCTS.filter(x => x.id !== p.id && x.category_slug === p.category_slug).concat(PRODUCTS.filter(x => x.id !== p.id && x.category_slug !== p.category_slug)).slice(0, 4);
  document.title = p.name + ' — Juana Love Macramé';
  app.innerHTML = `
    <div class="crumbs" style="padding:14px 28px">${'<a href="#/">Inicio</a> · <a href="#/tienda">Tienda</a>'}${p.category_name ? ` · <a href="#/tienda/${esc(p.category_slug)}">${esc(p.category_name)}</a>` : ''} · ${esc(p.name)}</div>
    <div class="pgallery ${p.images.length < 2 ? 'single' : ''}">${(p.images.length ? p.images : ['/img/logo.png']).map(i => `<img src="${esc(i)}" alt="${esc(p.name)}">`).join('')}</div>
    <section class="pmain">
      <div><h1>${esc(p.name)}</h1>${p.category_name ? `<div class="cat">${esc(p.category_name)}</div>` : ''}</div>
      <div class="pinfo">
        ${priceHtml(p)}
        ${disc ? `<div class="transfer">${money(p.price * (1 - disc / 100))} pagando con transferencia (${disc}% off)</div>` : ''}
        <div class="desc">${esc(p.description)}</div>
        ${p.variants.length ? `<div class="sizes-label">Talle</div><div class="sizes">${p.variants.map(v => `<button class="size ${v.name === variant ? 'active' : ''}" data-v="${esc(v.name)}" ${v.stock === 0 ? 'disabled' : ''}>${esc(v.name)}</button>`).join('')}</div>` : ''}
        ${p.available ? `<div style="display:flex;gap:10px;align-items:center;margin-bottom:12px"><div class="qty"><button id="qm">−</button><span id="qv">1</span><button id="qp">+</button></div><span class="muted" id="stockMsg"></span></div>
          <button class="btn block" id="addBtn">Agregar a la bolsa</button>`
          : `<button class="btn block" disabled>Sin stock</button>`}
        <a class="btn ghost block" style="margin-top:8px" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}?text=${encodeURIComponent('Hola! Quiero consultar por ' + p.name)}">Consultar por WhatsApp</a>
        <div class="pmeta">
          <details><summary>Envíos</summary><p>Enviamos a todo el país. ${Number(s.free_shipping_from) ? `Envío gratis en compras desde ${money(s.free_shipping_from)}. ` : ''}${esc(s.pickup_address)}.</p></details>
          <details><summary>Medios de pago</summary><p>Transferencia bancaria${disc ? ` (${disc}% de descuento)` : ''}, Mercado Pago o efectivo al retirar.</p></details>
          <details><summary>Cuidados</summary><p>Lavar a mano con agua fría y jabón neutro. Secar a la sombra, en horizontal. No usar secarropas.</p></details>
        </div>
      </div>
    </section>
    ${related.length ? `<div class="section-head"><h2>También te puede gustar</h2><a href="#/tienda">Ver todo</a></div><section class="grid">${related.map(card).join('')}</section>` : ''}`;
  const stockOf = () => { const v = p.variants.find(x => x.name === variant); return v ? v.stock : p.stock; };
  const upd = () => {
    const st = stockOf();
    $('#qv') && ($('#qv').textContent = qty);
    $('#stockMsg') && ($('#stockMsg').textContent = st != null && st <= 3 && st > 0 ? `¡Quedan ${st}!` : '');
  };
  app.querySelectorAll('.size').forEach(b => b.onclick = () => {
    variant = b.dataset.v; qty = 1;
    app.querySelectorAll('.size').forEach(x => x.classList.toggle('active', x === b)); upd();
  });
  if ($('#qm')) {
    $('#qm').onclick = () => { qty = Math.max(1, qty - 1); upd(); };
    $('#qp').onclick = () => { const st = stockOf(); qty = Math.min(st == null ? 20 : st, qty + 1); upd(); };
    $('#addBtn').onclick = () => addToCart(p, variant, qty);
  }
  app.querySelectorAll('.pgallery img').forEach(img => img.onclick = () => {
    const lb = document.createElement('div'); lb.className = 'lightbox'; lb.innerHTML = `<img src="${img.src}" alt="">`;
    lb.onclick = () => lb.remove(); document.body.appendChild(lb);
  });
  upd();
}

function checkout() {
  const s = STORE.settings;
  if (!cart.length) { app.innerHTML = `<div class="done"><h1>Tu bolsa está vacía</h1><p style="margin:20px 0">Sumá algo lindo antes de finalizar.</p><a class="btn" href="#/tienda">Ir a la tienda</a></div>`; return; }
  const saved = JSON.parse(localStorage.getItem('jl_customer') || '{}');
  let ship = saved.shipping_method || 'envio', pay = saved.payment_method || 'transferencia';
  const disc = Number(s.transfer_discount || 0);
  app.innerHTML = `
    <form class="checkout" id="ckForm" novalidate>
      <div>
        <h1>Checkout</h1>
        <h3>1. Tus datos</h3>
        <div class="fields">
          <div class="field full"><label>Nombre y apellido *</label><input name="customer_name" required autocomplete="name"></div>
          <div class="field"><label>Email *</label><input name="customer_email" type="email" required autocomplete="email"></div>
          <div class="field"><label>Teléfono / WhatsApp *</label><input name="customer_phone" type="tel" required autocomplete="tel"></div>
          <div class="field"><label>DNI</label><input name="customer_dni" inputmode="numeric"></div>
        </div>
        <h3>2. Entrega</h3>
        <label class="opt" data-ship="envio"><input type="radio" name="shipping_method" value="envio"><div><b>Envío a domicilio</b><small>Correo a todo el país · 3 a 7 días hábiles</small></div><span class="r" id="shipPrice"></span></label>
        <label class="opt" data-ship="retiro"><input type="radio" name="shipping_method" value="retiro"><div><b>Retiro</b><small>${esc(s.pickup_address)}</small></div><span class="r">Gratis</span></label>
        <div class="fields" id="addr" style="margin-top:12px">
          <div class="field full"><label>Calle, número, piso/depto *</label><input name="address" autocomplete="street-address"></div>
          <div class="field"><label>Ciudad *</label><input name="city" autocomplete="address-level2"></div>
          <div class="field"><label>Provincia *</label><input name="province" autocomplete="address-level1"></div>
          <div class="field"><label>Código postal *</label><input name="zip" autocomplete="postal-code"></div>
        </div>
        <h3>3. Pago</h3>
        <label class="opt" data-pay="transferencia"><input type="radio" name="payment_method" value="transferencia"><div><b>Transferencia bancaria</b><small>Te mostramos el alias al confirmar</small></div>${disc ? `<span class="r" style="color:var(--oliva)">${disc}% off</span>` : ''}</label>
        <label class="opt" data-pay="mercadopago"><input type="radio" name="payment_method" value="mercadopago"><div><b>Mercado Pago</b><small>Tarjetas de crédito, débito o dinero en cuenta</small></div></label>
        <label class="opt" data-pay="efectivo"><input type="radio" name="payment_method" value="efectivo"><div><b>Efectivo</b><small>Solo para retiro</small></div></label>
        <div class="field" style="margin-top:16px"><label>Notas para la compra (opcional)</label><textarea name="notes" rows="2"></textarea></div>
        <div id="ckErr"></div>
      </div>
      <aside class="summary">
        <h3 style="margin-top:0">Resumen</h3>
        ${cart.map(i => `<div class="citem"><img src="${esc(i.image)}" alt=""><div>${esc(i.name)}${i.variant ? `<div class="var">Talle ${esc(i.variant)}</div>` : ''}<div class="var">x${i.qty}</div></div><span class="price">${money(i.price * i.qty)}</span></div>`).join('')}
        <div style="margin-top:16px" id="totals"></div>
        <button class="btn block" id="payBtn" type="submit">Confirmar compra</button>
        <p class="muted" style="font-size:12px;margin-top:10px">Al confirmar reservamos tu pedido y te contactamos por WhatsApp.</p>
      </aside>
    </form>`;
  const f = $('#ckForm');
  for (const [k, v] of Object.entries(saved)) if (f.elements[k] && f.elements[k].type !== 'radio') f.elements[k].value = v;
  const calc = () => {
    const sub = cartSubtotal();
    const free = Number(s.free_shipping_from || 0);
    const shipCost = ship === 'envio' ? (free && sub >= free ? 0 : Number(s.shipping_cost || 0)) : 0;
    const d = pay === 'transferencia' ? Math.round(sub * disc / 100) : 0;
    $('#shipPrice').textContent = free && sub >= free ? 'Gratis' : money(s.shipping_cost);
    $('#totals').innerHTML = `<div class="row"><span>Subtotal</span><span class="price">${money(sub)}</span></div>
      ${d ? `<div class="row" style="color:var(--oliva)"><span>Descuento transferencia</span><span>−${money(d)}</span></div>` : ''}
      <div class="row"><span>Envío</span><span>${shipCost ? money(shipCost) : 'Gratis'}</span></div>
      <div class="row total"><span>Total</span><span class="price">${money(sub - d + shipCost)}</span></div>`;
    $('#addr').style.display = ship === 'envio' ? '' : 'none';
    f.querySelectorAll('[data-ship]').forEach(o => { o.classList.toggle('active', o.dataset.ship === ship); o.querySelector('input').checked = o.dataset.ship === ship; });
    f.querySelectorAll('[data-pay]').forEach(o => {
      const dis = o.dataset.pay === 'efectivo' && ship !== 'retiro';
      o.style.opacity = dis ? .45 : 1; o.querySelector('input').disabled = dis;
      o.classList.toggle('active', o.dataset.pay === pay); o.querySelector('input').checked = o.dataset.pay === pay;
    });
  };
  f.querySelectorAll('[data-ship] input').forEach(i => i.onchange = () => { ship = i.value; if (ship !== 'retiro' && pay === 'efectivo') pay = 'transferencia'; calc(); });
  f.querySelectorAll('[data-pay] input').forEach(i => i.onchange = () => { pay = i.value; calc(); });
  calc();
  f.onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    data.shipping_method = ship; data.payment_method = pay;
    const err = msg => { $('#ckErr').innerHTML = `<div class="error">${esc(msg)}</div>`; };
    if (!data.customer_name || !data.customer_email || !data.customer_phone) return err('Completá nombre, email y teléfono.');
    if (!/^\S+@\S+\.\S+$/.test(data.customer_email)) return err('Revisá el email.');
    if (ship === 'envio' && !(data.address && data.city && data.province && data.zip)) return err('Completá la dirección de envío.');
    localStorage.setItem('jl_customer', JSON.stringify({ ...data, notes: '' }));
    $('#payBtn').disabled = true; $('#payBtn').textContent = 'Procesando…';
    try {
      const order = await api('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, items: cart.map(i => ({ product_id: i.product_id, variant: i.variant, qty: i.qty })) }) });
      cart = []; saveCart();
      sessionStorage.setItem('jl_last_order', JSON.stringify({ ...order, name: data.customer_name }));
      PRODUCTS = await api('/api/products');
      location.hash = '#/gracias';
    } catch (ex) { err(ex.message); $('#payBtn').disabled = false; $('#payBtn').textContent = 'Confirmar compra'; }
  };
}

function thanks() {
  const o = JSON.parse(sessionStorage.getItem('jl_last_order') || 'null');
  if (!o) { location.hash = '#/'; return; }
  const p = o.payment;
  const msg = `Hola! Hice la compra #${o.number} por ${money(o.total)} a nombre de ${o.name}.` + (p.method === 'transferencia' ? ' Te envío el comprobante.' : '');
  let box = '';
  if (p.method === 'transferencia') box = `<p><b>Transferí ${money(o.total)} a:</b></p>
    <p>Alias: <b>${esc(p.alias)}</b> <button class="copy" onclick="navigator.clipboard.writeText('${esc(p.alias)}');toast('Alias copiado')">Copiar</button></p>
    ${p.cbu ? `<p>CBU/CVU: <b>${esc(p.cbu)}</b> <button class="copy" onclick="navigator.clipboard.writeText('${esc(p.cbu)}');toast('CBU copiado')">Copiar</button></p>` : ''}
    <p>Titular: ${esc(p.holder)}</p><p class="muted" style="margin-top:10px">Mandanos el comprobante por WhatsApp y despachamos tu pedido.</p>`;
  else if (p.method === 'mercadopago') box = p.mp_link
    ? `<p><b>Pagá ${money(o.total)} con Mercado Pago:</b></p><p style="margin-top:12px"><a class="btn" href="${esc(p.mp_link)}" target="_blank" rel="noopener">Pagar con Mercado Pago</a></p>`
    : `<p>Te enviamos el link de pago de Mercado Pago por WhatsApp en breve.</p>`;
  else box = `<p>Pagás ${money(o.total)} en efectivo al retirar. Te escribimos para coordinar.</p>`;
  app.innerHTML = `<div class="done">
    <p class="muted">Compra #${o.number}</p>
    <h1>¡Gracias, ${esc(o.name.split(' ')[0])}!</h1>
    <p style="margin-top:16px">Recibimos tu pedido. Reservamos tus productos.</p>
    <div class="box">${box}</div>
    <a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(o.whatsapp)}?text=${encodeURIComponent(msg)}">Avisar por WhatsApp</a>
    <p style="margin-top:20px"><a href="#/tienda" style="text-decoration:underline">Seguir comprando</a></p></div>`;
}

function help() {
  const s = STORE.settings;
  app.innerHTML = `<div class="page"><h1>Envíos y pagos</h1>
    <h3>Envíos</h3><p>Enviamos a todo el país por correo. Costo fijo de ${money(s.shipping_cost)}${Number(s.free_shipping_from) ? ` y gratis en compras desde ${money(s.free_shipping_from)}` : ''}. Despachamos dentro de las 48 hs hábiles de acreditado el pago.</p>
    <h3>Retiro</h3><p>${esc(s.pickup_address)}.</p>
    <h3>Pagos</h3><p>Transferencia bancaria${Number(s.transfer_discount) ? ` con ${s.transfer_discount}% de descuento` : ''}, Mercado Pago (tarjetas y dinero en cuenta) o efectivo al retirar.</p>
    <h3>Cambios</h3><p>Tenés 15 días desde que recibís tu pedido para cambiarlo. La prenda tiene que estar sin uso. Escribinos por WhatsApp.</p>
    <p style="margin-top:28px"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}">Escribinos</a></p></div>`;
}
function about() {
  const s = STORE.settings;
  const img = PRODUCTS.flatMap(p => p.images)[0];
  app.innerHTML = `<div class="page"><h1>Nosotras</h1><p style="font-size:17px">${esc(s.about)}</p>
    ${img ? `<img src="${esc(img)}" alt="" style="margin-top:30px;width:100%">` : ''}</div>`;
}
function notFound() { app.innerHTML = `<div class="done"><h1>No encontrado</h1><p style="margin:20px 0">Esta página no existe.</p><a class="btn" href="#/">Volver al inicio</a></div>`; }

// ---------- Router ----------
function route() {
  const h = (location.hash || '#/').slice(1).split('?')[0];
  const parts = h.split('/').filter(Boolean);
  document.title = 'Juana Love Macramé';
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('active', location.hash.startsWith(a.getAttribute('href')) && a.getAttribute('href') !== '#/'));
  window.scrollTo(0, 0);
  closeCart();
  if (!parts.length) return home();
  if (parts[0] === 'tienda') return catalog(parts[1]);
  if (parts[0] === 'producto') return product(decodeURIComponent(parts[1] || ''));
  if (parts[0] === 'checkout') return checkout();
  if (parts[0] === 'gracias') return thanks();
  if (parts[0] === 'ayuda') return help();
  if (parts[0] === 'nosotras') return about();
  notFound();
}
window.addEventListener('hashchange', route);

(async function init() {
  try {
    [STORE, PRODUCTS] = await Promise.all([api('/api/store'), api('/api/products')]);
  } catch { app.innerHTML = '<div class="empty">No pudimos cargar la tienda. Probá de nuevo en un rato.</div>'; return; }
  const s = STORE.settings;
  $('#announce').textContent = s.announcement || '';
  const navCats = STORE.categories.filter(c => PRODUCTS.some(p => p.category_slug === c.slug));
  const links = [['#/tienda', 'Tienda'], ...navCats.slice(0, 4).map(c => ['#/tienda/' + c.slug, c.name])];
  if (PRODUCTS.some(p => p.compare_price > p.price)) links.push(['#/tienda/sale', 'Sale']);
  $('#nav').innerHTML = links.map(([h, n]) => `<a href="${esc(h)}">${esc(n)}</a>`).join('');
  $('#mobileNav').innerHTML = `<a href="#/">Inicio</a>` + links.map(([h, n]) => `<a href="${esc(h)}">${esc(n)}</a>`).join('') + `<a href="#/ayuda">Ayuda</a>`;
  const ig = 'https://instagram.com/' + (s.instagram || '').replace('@', '');
  $('#igLink').href = ig; $('#fIg').href = ig; $('#fIg').textContent = '@' + (s.instagram || '').replace('@', '');
  $('#fEmail').textContent = s.email || '';
  $('#fWa').innerHTML = s.whatsapp ? `<a href="https://wa.me/${esc(s.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : '';
  $('#fCats').innerHTML = links.map(([h, n]) => `<a href="${esc(h)}">${esc(n)}</a>`).join('');
  $('#year').textContent = new Date().getFullYear();
  // refrescar precio/stock de lo guardado en el carrito
  cart = cart.filter(i => PRODUCTS.some(p => p.id === i.product_id)).map(i => ({ ...i, price: PRODUCTS.find(p => p.id === i.product_id).price }));
  renderCart();
  route();
})();
