// Panel de administración Juana Love
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Dos regiones: Europa (euros) y Argentina (pesos)
const FMT = { EUR: new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }), ARS: new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }) };
const money = (n, cur = 'EUR') => { const v = Math.round((Number(n) || 0) * 100) / 100; return (FMT[cur] || FMT.EUR).format(v).replace(/[.,]00(?=\D*$)/, ''); };
const RG = { eu: { name: 'Europa', code: 'EU', cur: 'EUR', sym: '€' }, ar: { name: 'Argentina', code: 'AR', cur: 'ARS', sym: '$' } };
let REGIONS_ON = ['eu', 'ar'];
const rtag = r => `<span class="tag ${r === 'ar' ? 'info' : 'neutral'}" title="${RG[r || 'eu'].name}">${RG[r || 'eu'].code}</span>`;
let TZ = 'Europe/Madrid';
// Fecha en la hora del país de la venta (Madrid o Buenos Aires)
const fdate = (s, region) => { if (!s) return ''; const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z'); if (isNaN(d)) return ''; const timeZone = region ? (region === 'ar' ? 'America/Argentina/Buenos_Aires' : 'Europe/Madrid') : TZ; return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', timeZone }) + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone }); };
let CATS = [];

async function api(url, opts = {}) {
  if (opts.body && !(opts.body instanceof FormData)) { opts.headers = { 'Content-Type': 'application/json' }; opts.body = JSON.stringify(opts.body); }
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.endsWith('/login')) { showLogin(); throw new Error('Sesión vencida'); }
  if (!r.ok) throw new Error(data.error || 'Error');
  return data;
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2400); }
function confirmBox(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise(res => {
    $('#modalBox').innerHTML = `<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p><div class="row"><button class="btn" id="mNo">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="mOk">${esc(okLabel)}</button></div>`;
    $('#modal').classList.remove('hidden');
    const close = v => { $('#modal').classList.add('hidden'); res(v); };
    $('#mNo').onclick = () => close(false); $('#mOk').onclick = () => close(true);
  });
}

const PAY = { pendiente: ['Pago pendiente', 'warn'], pagado: ['Pagado', 'ok'], reembolsado: ['Reembolsado', 'neutral'] };
const SHIP = { sin_preparar: ['Por preparar', 'neutral'], preparado: ['Preparado', 'info'], enviado: ['Enviado', 'info'], entregado: ['Entregado', 'ok'] };
const PM = { paypal: 'PayPal', bizum: 'Bizum', transferencia: 'Transferencia', efectivo: 'Efectivo', mercadopago: 'Mercado Pago', giftcard: 'Gift card' };
// Categorías ordenadas: cada principal seguida de sus subcategorías
const catTree = cats => cats.filter(c => !c.parent_id).flatMap(c => [c, ...cats.filter(k => k.parent_id === c.id)]).concat(cats.filter(c => c.parent_id && !cats.some(x => x.id === c.parent_id)));
const catLabel = (cats, c) => { const p = c.parent_id && cats.find(x => x.id === c.parent_id); return p ? `${p.name} › ${c.name}` : c.name; };
const tag = ([l, c]) => `<span class="tag ${c}">${esc(l)}</span>`;

// ---------- Login ----------
function showLogin() { $('#shell').classList.add('hidden'); $('#login').classList.remove('hidden'); $('#pass').focus(); }
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  try { await api('/api/admin/login', { method: 'POST', body: { password: $('#pass').value } }); $('#login').classList.add('hidden'); start(); }
  catch (ex) { $('#loginErr').textContent = ex.message; }
};
$('#logout').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }); showLogin(); };
$('#burger').onclick = () => { $('#side').classList.add('show'); $('#sideOverlay').classList.add('show'); };
$('#sideOverlay').onclick = () => { $('#side').classList.remove('show'); $('#sideOverlay').classList.remove('show'); };

function setNav(key, crumb) {
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === key || (key.startsWith('productos') && a.dataset.nav === 'productos') || (key === 'productos' && a.dataset.nav === 'productos-lista')));
  $('#crumb').innerHTML = crumb || '';
  $('#side').classList.remove('show'); $('#sideOverlay').classList.remove('show');
}
async function refreshBadge() {
  try { const d = await api('/api/admin/dashboard'); $('#navPending').textContent = d.pending_payment || ''; } catch {}
}

// ---------- Inicio ----------
async function dashboard() {
  setNav('inicio', 'Inicio');
  const [d, cfg] = await Promise.all([api('/api/admin/dashboard'), api('/api/admin/settings')]);
  const codes = Object.keys(d.regions);
  // Vista: una región, o todo junto convertido a dólares
  let mode = localStorage.getItem('jl_dash') || codes[0];
  if (mode !== 'usd' && !codes.includes(mode)) mode = codes[0];
  const rate = { EUR: Number(String(cfg.usd_per_eur).replace(',', '.')) || 0, ARS: Number(String(cfg.ars_per_usd).replace(',', '.')) || 0 };
  const toUsd = (v, cur) => cur === 'USD' ? v : cur === 'EUR' ? (rate.EUR ? v * rate.EUR : null) : (rate.ARS ? v / rate.ARS : null);
  const fmtUsd = v => v == null ? '—' : 'US$ ' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: v < 100 ? 2 : 0 }).format(v);
  const view1 = () => {
    if (mode !== 'usd') { const x = d.regions[mode]; return { fmt: v => money(v, x.currency), today: x.sales_today, month: x.sales_month, last7: x.last7, pending: x.pending_payment, ship: x.to_ship, missing: [] }; }
    const missing = codes.filter(r => !toUsd(1, d.regions[r].currency)).map(r => RG[r].name);
    const add = key => codes.reduce((a, r) => { const x = d.regions[r], u = toUsd(x[key].v, x.currency); return { v: a.v + (u || 0), c: a.c + x[key].c }; }, { v: 0, c: 0 });
    const last7 = d.regions[codes[0]].last7.map((day, i) => ({ d: day.d, ...codes.reduce((a, r) => { const x = d.regions[r].last7[i], u = toUsd(x.v, d.regions[r].currency); return { v: a.v + (u || 0), c: a.c + x.c }; }, { v: 0, c: 0 }) }));
    return { fmt: fmtUsd, today: add('sales_today'), month: add('sales_month'), last7, pending: codes.reduce((a, r) => a + d.regions[r].pending_payment, 0), ship: codes.reduce((a, r) => a + d.regions[r].to_ship, 0), missing };
  };
  const draw = () => {
    const x = view1(), max = Math.max(...x.last7.map(v => v.v), 1);
    const ventas = c => `${c} venta${c === 1 ? '' : 's'} pagada${c === 1 ? '' : 's'}`;
    $('#dashTop').innerHTML = `
      <div class="seg">${codes.map(r => `<button type="button" data-m="${r}" class="${mode === r ? 'on' : ''}">${RG[r].name} <small>${RG[r].cur}</small></button>`).join('')}<button type="button" data-m="usd" class="${mode === 'usd' ? 'on' : ''}">${codes.length > 1 ? 'Todo en dólares' : 'En dólares'} <small>US$</small></button></div>
      ${mode === 'usd' ? `<div class="card rates"><h2>Cotización <small>Solo para ver los números en dólares. No cambia ningún precio.</small></h2>
        <div class="f-row">${codes.includes('eu') ? `<div class="f"><label>1 € equivale a (US$)</label><input id="rEur" type="number" min="0" step="0.0001" value="${esc(cfg.usd_per_eur)}" placeholder="Ej: 1.08"></div>` : ''}
        ${codes.includes('ar') ? `<div class="f"><label>1 US$ equivale a (pesos)</label><input id="rArs" type="number" min="0" step="0.01" value="${esc(cfg.ars_per_usd)}" placeholder="Ej: 1450"></div>` : ''}</div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="btn sm primary" id="rSave">Guardar cotización</button><span class="hint" style="margin:0">Actualizala cuando quieras (por ejemplo, con el dólar MEP o el del banco).</span></div>
        ${x.missing.length ? `<p class="hint" style="color:var(--warn,#a0661b)">Falta la cotización de ${x.missing.join(' y ')}: esas ventas no se suman.</p>` : ''}</div>` : ''}
      <div class="stats">
        <div class="stat"><div class="l">Ventas de hoy</div><div class="v">${x.fmt(x.today.v)}</div><div class="s">${ventas(x.today.c)}</div></div>
        <div class="stat"><div class="l">Ventas del mes</div><div class="v">${x.fmt(x.month.v)}</div><div class="s">${ventas(x.month.c)}</div></div>
        <a class="stat ${x.pending ? 'hl' : ''}" href="#/ventas?f=pendiente"><div class="l">Pagos por confirmar</div><div class="v">${x.pending}</div><div class="s">Ver ventas →</div></a>
        <a class="stat ${x.ship ? 'hl' : ''}" href="#/ventas?f=enviar"><div class="l">Por enviar</div><div class="v">${x.ship}</div><div class="s">Ventas pagadas sin despachar →</div></a>
      </div>
      <div class="card"><h2>Facturación últimos 7 días <small>${mode === 'usd' ? 'todo junto, en dólares' : RG[mode].name} · solo ventas pagadas</small></h2>
        <div class="chart">${x.last7.map(v => `<div class="col"><span class="val">${v.v ? x.fmt(v.v) : ''}</span><div class="bar" style="height:${(v.v / max) * 100}%"></div><span class="d">${new Date(v.d + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short' })}</span></div>`).join('')}</div></div>`;
    $('#dashTop').querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; localStorage.setItem('jl_dash', mode); draw(); });
    const rs = $('#rSave'); if (rs) rs.onclick = async () => {
      const body = {}; if ($('#rEur')) body.usd_per_eur = $('#rEur').value; if ($('#rArs')) body.ars_per_usd = $('#rArs').value;
      Object.assign(cfg, await api('/api/admin/settings', { method: 'PUT', body })); rate.EUR = Number(cfg.usd_per_eur) || 0; rate.ARS = Number(cfg.ars_per_usd) || 0;
      toast('Cotización guardada ✓'); draw();
    };
  };
  view.innerHTML = `
    <div class="ph"><h1>¡Hola! 👋</h1><div class="actions"><a class="btn primary" href="#/productos/nuevo">+ Agregar producto</a></div></div>
    <div id="dashTop"></div>
    <div class="two">
      <div>
        <div class="card" style="padding:0"><h2 style="padding:18px 20px 0">Últimas ventas <a href="#/ventas" class="btn sm">Ver todas</a></h2>
          ${d.recent.length ? `<table><tbody>${d.recent.map(o => `<tr class="click" onclick="location.hash='#/ventas/${o.id}'"><td><b>#${o.number}</b> ${REGIONS_ON.length > 1 ? rtag(o.region) : ''}</td><td>${esc(o.customer_name)}</td><td class="num">${money(o.total, o.currency)}</td><td class="hide-m">${o.status === 'cancelada' ? tag(['Cancelada', 'bad']) : tag(PAY[o.payment_status])}</td></tr>`).join('')}</tbody></table>`
            : '<div class="empty"><b>Todavía no hay ventas</b>Cuando alguien compre, la vas a ver acá.</div>'}
        </div>
      </div>
      <div>
        <div class="card"><h2>Stock bajo</h2>
          ${d.low_stock.length ? d.low_stock.map(p => `<a href="#/productos/${p.id}" class="pname" style="margin-bottom:10px"><img class="thumb" src="${esc(p.image || '/img/logo.png')}" alt="">
            <div>${esc(p.name)} ${REGIONS_ON.length > 1 ? rtag(p.region) : ''}<div class="muted" style="font-size:12px">${p.stock === 0 ? 'Sin stock' : `Quedan ${p.stock}`}</div></div></a>`).join('') : '<p class="muted">Todo en orden 👌</p>'}
        </div>
        <div class="card"><h2>Accesos rápidos</h2>
          <div style="display:flex;flex-direction:column;gap:8px">
            <a class="btn" href="#/productos/nuevo">Cargar un producto</a>
            <a class="btn" href="#/categorias">Editar categorías</a>
            <a class="btn" href="#/configuracion">Datos de pago y envío</a>
          </div>
        </div>
      </div>
    </div>`;
  draw();
}

// ---------- Productos ----------
async function products() {
  setNav('productos', 'Productos');
  const [list, cats] = await Promise.all([api('/api/admin/products'), api('/api/admin/categories')]);
  CATS = cats;
  view.innerHTML = `
    <div class="ph"><h1>Productos</h1><div class="actions"><a class="btn primary" href="#/productos/nuevo">+ Agregar producto</a></div></div>
    <div class="tablewrap">
      <div class="filters"><input id="q" placeholder="Buscar por nombre o SKU"><select id="fc"><option value="">Todas las categorías</option>${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
        <select id="fs"><option value="">Todos</option><option value="visible">Visibles</option><option value="oculto">Ocultos</option><option value="sinstock">Sin stock</option></select></div>
      <div id="plist"></div>
    </div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase(), fc = $('#fc').value, fs = $('#fs').value;
    const rows = list.filter(p => (!q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q)) && (!fc || String(p.category_id) === fc)
      && (!fs || (fs === 'visible' && p.visible) || (fs === 'oculto' && !p.visible) || (fs === 'sinstock' && (p.total_stock === 0 || p.total_stock_ar === 0))));
    $('#plist').innerHTML = !list.length ? '<div class="empty"><b>Cargá tu primer producto</b>Sumá fotos, precio y talles en un minuto.<br><br><a class="btn primary" href="#/productos/nuevo">+ Agregar producto</a></div>'
      : !rows.length ? '<div class="empty">No hay productos con esos filtros.</div>'
      : `<table><thead><tr><th>Producto</th><th>Stock</th><th>Precio</th><th class="hide-m">Categoría</th><th>Visible</th><th></th></tr></thead><tbody>
      ${rows.map(p => `<tr class="click" data-id="${p.id}">
        <td><div class="pname"><img class="thumb" src="${esc(p.images[0] || '/img/logo.png')}" alt=""><div>${esc(p.name)}${p.featured ? ' <span class="tag neutral">Destacado</span>' : ''}${p.mto_mode === 'yes' || (!p.mto_mode && p.made_to_order) ? ' <span class="tag info">Por encargo</span>' : p.mto_mode === 'no' ? ' <span class="tag neutral">No se encarga</span>' : ''}${p.sku ? `<div class="muted" style="font-size:12px">${esc(p.sku)}</div>` : ''}</div></div></td>
        <td class="num">${REGIONS_ON.map(r => { const t = r === 'ar' ? p.total_stock_ar : p.total_stock, sells = p['show_' + r] !== false && Number(r === 'ar' ? p.price_ar : p.price) > 0;
          return `<div>${REGIONS_ON.length > 1 ? `<small class="muted">${RG[r].code}</small> ` : ''}${!sells ? '<span class="muted">—</span>' : t == null ? '<span class="muted">∞</span>' : t === 0 ? '<span class="tag bad">Sin stock</span>' : t}</div>`; }).join('')}</td>
        <td class="num">${REGIONS_ON.map(r => { const pr = r === 'ar' ? p.price_ar : p.price, cp = r === 'ar' ? p.compare_price_ar : p.compare_price;
          if (p['show_' + r] === false) return `<div><span class="muted">${REGIONS_ON.length > 1 ? `<small>${RG[r].code}</small> ` : ''}Oculto en ${RG[r].name}</span></div>`;
          return `<div>${Number(pr) > 0 ? money(pr, RG[r].cur) + (cp ? ` <s class="muted">${money(cp, RG[r].cur)}</s>` : '') : `<span class="muted">No se vende en ${RG[r].name}</span>`}</div>`; }).join('')}</td>
        <td class="hide-m">${esc(p.category_name || '—')}</td>
        <td><label class="switch" onclick="event.stopPropagation()"><input type="checkbox" ${p.visible ? 'checked' : ''} data-vis="${p.id}"><span></span></label></td>
        <td><button class="btn sm danger" data-del="${p.id}" onclick="event.stopPropagation()">Borrar</button></td>
      </tr>`).join('')}</tbody></table>`;
    $('#plist').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => location.hash = '#/productos/' + tr.dataset.id);
    $('#plist').querySelectorAll('[data-vis]').forEach(i => i.onchange = async () => {
      await api('/api/admin/products/' + i.dataset.vis, { method: 'PATCH', body: { visible: i.checked } });
      list.find(p => p.id == i.dataset.vis).visible = i.checked;
      toast(i.checked ? 'Producto visible en la tienda' : 'Producto oculto');
    });
    $('#plist').querySelectorAll('[data-del]').forEach(b => b.onclick = async e => {
      e.stopPropagation(); // que no abra el producto al tocar "Borrar"
      const p = list.find(x => x.id == b.dataset.del);
      if (!await confirmBox('¿Borrar producto?', `"${p.name}" se va a eliminar de la tienda. Esta acción no se puede deshacer.`, 'Borrar', true)) return;
      await api('/api/admin/products/' + p.id, { method: 'DELETE' });
      list.splice(list.indexOf(p), 1); draw(); toast('Producto borrado');
    });
  };
  ['q', 'fc', 'fs'].forEach(id => $('#' + id).oninput = draw);
  draw();
}

// Achica las fotos en el navegador antes de subirlas (más rápido desde el celular)
function resizeImage(file, max = 1600) {
  return new Promise(resolve => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return resolve(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      if (k === 1 && file.size < 1.5e6) return resolve(file);
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => resolve(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', .86);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

async function productForm(id) {
  const isNew = id === 'nuevo';
  setNav('productos', `<a href="#/productos">Productos</a> / ${isNew ? 'Nuevo producto' : 'Editar producto'}`);
  const [p, cats, cfg, promos, charts] = await Promise.all([isNew ? Promise.resolve(null) : api('/api/admin/products/' + id), api('/api/admin/categories'), api('/api/admin/settings'), api('/api/admin/promos'), api('/api/admin/sizecharts')]);
  const MTO_GENERAL = cfg.mto_all === '1' ? `se puede encargar, demora ${esc(cfg.mto_days || '—')} + envío` : 'no se encarga (muestra "Sin stock")';
  const st = p ? JSON.parse(JSON.stringify(p)) : { name: '', description: '', price: '', compare_price: '', price_ar: '', compare_price_ar: '', category_id: '', images: [], variants: [], stock: '', stock_ar: '', colors: [], sku: '', mto_mode: 'default', mto_days: '', visible: true, featured: false };
  let useVariants = st.variants.length > 0;
  const two = REGIONS_ON.length > 1;
  const priceBlock = r => { const pk = r === 'ar' ? 'price_ar' : 'price', ck = r === 'ar' ? 'compare_price_ar' : 'compare_price';
    const on = st['show_' + r] !== false;
    return `${two ? `<div class="rhead ${r === REGIONS_ON[0] ? 'first' : ''}"><b>${RG[r].name} <span class="muted" style="font-weight:400">(${RG[r].cur})</span></b>
      <label class="rshow"><input type="checkbox" name="show_${r}" ${on ? 'checked' : ''}> Mostrar en la tienda de ${RG[r].name}</label></div>` : ''}
    <div class="f-row rprices ${on ? '' : 'off'}" data-rp="${r}">
      <div class="f"><label>Precio</label><div class="prefix"><span>${RG[r].sym}</span><input name="${pk}" type="number" min="0" step="0.01" value="${esc(st[pk] ?? '')}" placeholder="${two ? 'Vacío = no se vende acá' : '0'}"></div></div>
      <div class="f"><label>Precio anterior (tachado)</label><div class="prefix"><span>${RG[r].sym}</span><input name="${ck}" type="number" min="0" step="0.01" value="${esc(st[ck] ?? '')}" placeholder="Opcional"></div></div>
    </div>`; };
  view.innerHTML = `
    <div class="ph"><h1>${isNew ? 'Nuevo producto' : esc(st.name)}</h1>${!isNew ? `<div class="actions"><a class="btn" href="/#/producto/${esc(st.slug)}" target="_blank">Ver en la tienda ↗</a></div>` : ''}</div>
    <form class="form" id="pf" novalidate>
      <div>
        <div class="card"><h2>Fotos <small>La primera es la principal. Arrastrá para ordenar.</small></h2>
          <div class="photos" id="photos"></div>
          <input type="file" id="file" accept="image/*" multiple hidden>
        </div>
        <div class="card"><h2>Nombre y descripción</h2>
          <div class="f"><label>Nombre *</label><input name="name" value="${esc(st.name)}" placeholder="Ej: Vestido Duna" required></div>
          <div class="f"><label>Descripción</label><textarea name="description" placeholder="Material, medidas, cómo se usa, cuidados…">${esc(st.description)}</textarea></div>
        </div>
        <div class="card"><h2>Precios${two ? ' <small>Cargá cada precio a mano: no se convierten solos</small>' : ''}</h2>
          ${REGIONS_ON.map(priceBlock).join('')}
          <div class="hint">${two ? 'Destildá una región para que el producto no aparezca ahí (el precio queda guardado). ' : ''}Con precio anterior, el producto aparece en "Sale".</div>
        </div>
        <div class="card"><h2>Talles y stock</h2>
          <div class="check"><div><b>¿Tiene talles o colores?</b><div class="muted" style="font-size:13px">Ej: talles S, M, L · colores Arena, Cacao</div></div><label class="switch"><input type="checkbox" id="useVar" ${useVariants ? 'checked' : ''}><span></span></label></div>
          <div id="stockBox"></div>
          <div class="f" style="border-top:1px solid var(--line);padding-top:12px;margin-top:12px"><label>Cuando no hay stock</label>
            <select name="mto_mode" id="mtoMode">${[['default', 'Usar la configuración general'], ['yes', 'Se puede encargar'], ['no', 'Mostrar "Sin stock" (no se encarga)']].map(([v, l]) => `<option value="${v}" ${(st.mto_mode || (st.made_to_order ? 'yes' : 'default')) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <div class="hint">La configuración general (Configuración → General) hoy dice: <b>${MTO_GENERAL}</b>.</div></div>
          <div class="f" id="mtoDays" style="${(st.mto_mode || (st.made_to_order ? 'yes' : 'default')) === 'yes' ? '' : 'display:none'}"><label>Demora de este producto</label><input name="mto_days" value="${esc(st.mto_days || '')}" placeholder="Vacío = la demora general"><div class="hint">Ej: 15 a 20 días. Después se suma el envío.</div></div>
          <div class="f" style="margin-top:12px"><label>SKU (código interno)</label><input name="sku" value="${esc(st.sku)}" placeholder="Opcional"></div>
        </div>
        <div class="card"><h2>Características <small>La clienta elige una opción de cada una. Ej: Hilo → Algodón, Poliéster</small></h2>
          <div id="optBox"></div>
          <button type="button" class="btn sm" id="addOpt" style="margin-top:8px">+ Característica</button>
          <div class="hint" style="margin-top:8px">No cambian el precio ni el stock: quedan anotadas en la venta.</div>
        </div>
        <div class="card"><h2>Talles y medidas</h2>
          <div class="check" style="margin-bottom:12px"><div><b>Pedir medidas al terminar la compra</b><div class="muted" style="font-size:13px">Después de pagar, a la clienta le aparece "¿Querés completar tus medidas para este pedido?" (Sí / No). Si dice que sí, carga altura, peso, medidas y calce, y quedan guardadas en la venta. Apagado: no se piden.</div></div><label class="switch"><input type="checkbox" name="ask_measures" id="askM" ${st.ask_measures !== false ? 'checked' : ''}><span></span></label></div>
          <div id="askBox" style="${st.ask_measures !== false ? '' : 'display:none'}">
          <div class="f"><label>Tipo de prenda (qué medidas se piden al agregarla)</label><select name="fit_type">${[['', 'Automático (según nombre y categoría)'], ['superior', 'Parte de arriba: top, remera, camisa'], ['inferior', 'Parte de abajo: falda, short'], ['set', 'Set completo o vestido (arriba y abajo)'], ['hombreras', 'Hombreras'], ['ninguna', 'Accesorio: no pedir medidas']].map(([v, l]) => `<option value="${v}" ${(st.fit_type || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <div class="hint">Además de altura y peso pide ${'<b>arriba</b>: busto, bajo busto, espalda, cintura · <b>abajo</b>: cintura, cadera, largo · <b>hombreras</b>: hombro a hombro, brazo, busto'}. Las medidas quedan guardadas en la venta.</div></div>
          </div>
          <div class="f"><label>Tabla de talles</label><select name="size_chart_id"><option value="">Sin tabla</option>${charts.map(c => `<option value="${c.id}" ${c.id === st.size_chart_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
            <div class="hint">En la prenda aparece el link "Tabla de talles". <a href="#/talles" style="text-decoration:underline">Crear o editar tablas</a></div></div>
          <div class="check"><div><b>Se puede hacer a medida</b><div class="muted" style="font-size:13px">La clienta elige "A medida", carga sus medidas y deja un comentario. Se teje por encargo (no descuenta stock).</div></div><label class="switch"><input type="checkbox" name="custom_size" ${st.custom_size ? 'checked' : ''}><span></span></label></div>
        </div>
      </div>
      <div>
        <div class="card"><h2>Mostrar en la tienda</h2>
          <div class="check"><span>Visible</span><label class="switch"><input type="checkbox" name="visible" ${st.visible ? 'checked' : ''}><span></span></label></div>
          <div class="check"><span>Destacado en el inicio</span><label class="switch"><input type="checkbox" name="featured" ${st.featured ? 'checked' : ''}><span></span></label></div>
        </div>
        <div class="card"><h2>Categoría</h2>
          <div class="f"><select name="category_id"><option value="">Sin categoría</option>${catTree(cats).map(c => `<option value="${c.id}" ${c.id == st.category_id ? 'selected' : ''}>${esc(catLabel(cats, c))}</option>`).join('')}</select>
          <div class="hint"><a href="#/categorias" style="text-decoration:underline">Administrar categorías</a></div></div>
        </div>
        <div class="card"><h2>Promociones</h2>
          ${promos.filter(x => x.scope === 'products').map(x => `<label class="pcheck"><input type="checkbox" name="promo_ids" value="${x.id}" ${!isNew && x.product_ids.includes(Number(id)) ? 'checked' : ''}> <span><b>${esc(x.name)}</b> <span class="muted">${promoKind(x)}${x.active ? '' : ' · pausada'}</span></span></label>`).join('')}
          ${promos.filter(x => x.scope !== 'products').map(x => `<div class="hint" style="margin:6px 0">• <b>${esc(x.name)}</b> (${promoKind(x)}) ${x.scope === 'all' ? 'aplica a toda la tienda' : `aplica a: ${esc(x.category_ids.map(c => (cats.find(k => k.id === c) || {}).name).filter(Boolean).join(', '))}`}${x.active ? '' : ' · pausada'}</div>`).join('')}
          ${promos.length ? '' : '<div class="hint">Todavía no hay promociones.</div>'}
          <div class="hint" style="margin-top:8px"><a href="#/promos/nueva" style="text-decoration:underline">Crear una promoción</a></div>
        </div>
      </div>
      <div class="savebar" style="grid-column:1/-1">
        <a class="btn" href="#/productos">Cancelar</a>
        <button class="btn primary" id="saveBtn">${isNew ? 'Crear producto' : 'Guardar cambios'}</button>
      </div>
    </form>`;

  // Fotos
  const drawPhotos = () => {
    $('#photos').innerHTML = st.images.map((src, i) => `<div class="photo" draggable="true" data-i="${i}"><img src="${esc(src)}" alt="">${i === 0 ? '<span class="main-tag">Principal</span>' : ''}<button type="button" class="x" data-rm="${i}" aria-label="Quitar">×</button></div>`).join('')
      + `<label class="drop" id="drop" for="file"><b>+</b>Agregar fotos<br><span style="font-size:11px">o arrastralas acá</span></label>`;
    $('#photos').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { st.images.splice(+b.dataset.rm, 1); drawPhotos(); });
    let from = null;
    $('#photos').querySelectorAll('.photo').forEach(el => {
      el.ondragstart = () => { from = +el.dataset.i; el.classList.add('dragging'); };
      el.ondragend = () => el.classList.remove('dragging');
      el.ondragover = e => e.preventDefault();
      el.ondrop = e => { e.preventDefault(); e.stopPropagation(); const to = +el.dataset.i; if (from == null || from === to) return; const [m] = st.images.splice(from, 1); st.images.splice(to, 0, m); drawPhotos(); };
    });
    const drop = $('#drop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files); };
  };
  async function uploadFiles(files) {
    const list = [...files].slice(0, 10);
    for (const [i, f] of list.entries()) {
      $('#drop').innerHTML = `<b>…</b>Subiendo ${i + 1} de ${list.length}`;
      const fd = new FormData(); fd.append('images', await resizeImage(f));
      try { const r = await api('/api/admin/upload', { method: 'POST', body: fd }); st.images.push(...r.urls); }
      catch (ex) { toast(`No se pudo subir ${f.name}: ${ex.message}`); }
    }
    drawPhotos(); if (useVariants) drawStock();
  }
  $('#file').onchange = e => { if (e.target.files.length) uploadFiles(e.target.files); e.target.value = ''; };
  drawPhotos();

  // Talles y colores → una combinación por color × talle, cada una con su stock por región
  const SK = { eu: 'stock', ar: 'stock_ar' };
  const vname = (c, z) => [c, z].filter(Boolean).join(' / ');
  st.colors = (st.colors || []).map(c => ({ name: c.name || '', hex: c.hex || '', image: c.image || '' }));
  st.variants.forEach(v => { if (v.size == null && v.color == null) { v.size = v.name; v.color = ''; } v.color = v.color || ''; v.size = v.size || ''; });
  let sizes = [...new Set(st.variants.map(v => v.size).filter(Boolean))];
  if (!st.colors.length) st.colors = [...new Set(st.variants.map(v => v.color).filter(Boolean))].map(n => ({ name: n, hex: '', image: '' }));
  const rebuild = () => {
    const old = st.variants;
    const cols = [...new Set(st.colors.map(c => c.name.trim()).filter(Boolean))], zs = [...new Set(sizes.map(z => z.trim()).filter(Boolean))];
    const combos = cols.length && zs.length ? cols.flatMap(c => zs.map(z => [c, z])) : cols.length ? cols.map(c => [c, '']) : zs.map(z => ['', z]);
    st.variants = combos.map(([c, z]) => {
      const o = old.find(v => v.name === vname(c, z)) || old.find(v => v.size === z && !v.color && c === cols[0]) || old.find(v => v.color === c && !v.size && z === zs[0]);
      return { name: vname(c, z), color: c, size: z, stock: o ? o.stock : '', stock_ar: o ? o.stock_ar : '' };
    });
  };
  const drawTable = () => {
    const box = $('#comboBox'); if (!box) return;
    const cols = `grid-template-columns:1fr ${REGIONS_ON.map(() => '90px').join(' ')}`;
    box.innerHTML = st.variants.length ? `<div class="vrow muted" style="font-size:12px;${cols}"><span>${st.colors.some(c => c.name.trim()) && sizes.some(z => z.trim()) ? 'Color / talle' : st.colors.some(c => c.name.trim()) ? 'Color' : 'Talle'}</span>${REGIONS_ON.map(r => `<span>Stock${two ? ' ' + RG[r].code : ''}</span>`).join('')}</div>
      ${st.variants.map((v, i) => `<div class="vrow" style="${cols}"><span style="align-self:center">${esc(v.name)}</span>${REGIONS_ON.map(r => `<input data-vs="${i}" data-k="${SK[r]}" type="number" min="0" value="${esc(v[SK[r]] ?? '')}" placeholder="∞">`).join('')}</div>`).join('')}`
      : '<p class="muted" style="font-size:13px">Agregá al menos un talle o un color.</p>';
    box.querySelectorAll('[data-vs]').forEach(i => i.oninput = () => st.variants[i.dataset.vs][i.dataset.k] = i.value);
  };
  const drawStock = () => {
    if (!useVariants) {
      $('#stockBox').innerHTML = `<div class="f-row" style="margin-top:12px">${REGIONS_ON.map(r => `<div class="f"><label>Stock${two ? ' ' + RG[r].name : ''}</label><input type="number" min="0" data-ss="${SK[r]}" value="${esc(st[SK[r]] ?? '')}" placeholder="Vacío = sin límite"></div>`).join('')}</div>`;
      $('#stockBox').querySelectorAll('[data-ss]').forEach(i => i.oninput = () => st[i.dataset.ss] = i.value);
      return;
    }
    if (!st.variants.length && !sizes.length && !st.colors.length) { sizes = ['S', 'M', 'L']; rebuild(); }
    $('#stockBox').innerHTML = `
      <div style="margin-top:14px"><b style="font-size:13px">Talles</b>
        <div class="chips">${sizes.map((z, i) => `<span class="chip"><input data-z="${i}" value="${esc(z)}" placeholder="Ej: M" size="5"><button type="button" data-zr="${i}" aria-label="Quitar">×</button></span>`).join('')}<button type="button" class="btn sm" id="addSize">+ Talle</button></div></div>
      <div style="margin-top:14px"><b style="font-size:13px">Colores</b> <span class="muted" style="font-size:12px">(opcional)</span>
        ${st.colors.map((c, i) => `<div class="color-row"><input type="color" data-ch="${i}" value="${esc(c.hex || '#d9c7b0')}" title="Color de la muestra"><input data-cn="${i}" value="${esc(c.name)}" placeholder="Ej: Arena">
          <select data-ci="${i}" title="Foto que se muestra al elegir este color"><option value="">Foto: la principal</option>${st.images.map((u, k) => `<option value="${esc(u)}" ${u === c.image ? 'selected' : ''}>Foto ${k + 1}</option>`).join('')}</select>
          <button type="button" class="btn sm danger" data-cr="${i}" aria-label="Quitar">×</button></div>`).join('')}
        <button type="button" class="btn sm" id="addColor" style="margin-top:6px">+ Color</button></div>
      <div style="margin-top:16px"><b style="font-size:13px">Stock</b><div class="variants" id="comboBox" style="margin-top:6px"></div>
        <div class="hint" style="margin-top:8px">Stock vacío = sin límite. Un 0 en una combinación la marca sin stock (o por encargo).${two ? ' El stock de cada región es aparte.' : ''}</div></div>`;
    const sb = $('#stockBox');
    sb.querySelectorAll('[data-z]').forEach(i => i.onchange = () => { sizes[i.dataset.z] = i.value; rebuild(); drawTable(); });
    sb.querySelectorAll('[data-zr]').forEach(b => b.onclick = () => { sizes.splice(+b.dataset.zr, 1); rebuild(); drawStock(); });
    $('#addSize').onclick = () => { sizes.push(''); drawStock(); sb.querySelector(`[data-z="${sizes.length - 1}"]`).focus(); };
    sb.querySelectorAll('[data-cn]').forEach(i => i.onchange = () => { st.colors[i.dataset.cn].name = i.value; rebuild(); drawTable(); });
    sb.querySelectorAll('[data-ch]').forEach(i => i.oninput = () => st.colors[i.dataset.ch].hex = i.value);
    sb.querySelectorAll('[data-ci]').forEach(i => i.onchange = () => st.colors[i.dataset.ci].image = i.value);
    sb.querySelectorAll('[data-cr]').forEach(b => b.onclick = () => { st.colors.splice(+b.dataset.cr, 1); rebuild(); drawStock(); });
    $('#addColor').onclick = () => { st.colors.push({ name: '', hex: '#d9c7b0', image: '' }); drawStock(); sb.querySelector(`[data-cn="${st.colors.length - 1}"]`).focus(); };
    drawTable();
  };
  // Características
  st.options = (st.options || []).map(o => ({ name: o.name, values: (o.values || []).join(', ') }));
  const drawOptsEd = () => {
    $('#optBox').innerHTML = st.options.length ? st.options.map((o, i) => `<div class="opt-row"><input data-on="${i}" value="${esc(o.name)}" placeholder="Ej: Hilo"><input data-ov="${i}" value="${esc(o.values)}" placeholder="Opciones separadas por coma: Algodón, Poliéster"><button type="button" class="btn sm danger" data-or="${i}" aria-label="Quitar">×</button></div>`).join('')
      : '<p class="muted" style="font-size:13px">Sin características. Ej: tipo de hilo, largo de los flecos, con o sin forro.</p>';
    $('#optBox').querySelectorAll('[data-on]').forEach(i => i.oninput = () => st.options[i.dataset.on].name = i.value);
    $('#optBox').querySelectorAll('[data-ov]').forEach(i => i.oninput = () => st.options[i.dataset.ov].values = i.value);
    $('#optBox').querySelectorAll('[data-or]').forEach(b => b.onclick = () => { st.options.splice(+b.dataset.or, 1); drawOptsEd(); });
  };
  $('#addOpt').onclick = () => { st.options.push({ name: '', values: '' }); drawOptsEd(); $('#optBox').querySelector(`[data-on="${st.options.length - 1}"]`).focus(); };
  drawOptsEd();
  $('#askM').onchange = e => { $('#askBox').style.display = e.target.checked ? '' : 'none'; };
  $('#useVar').onchange = e => { useVariants = e.target.checked; drawStock(); };
  $('#mtoMode').onchange = e => { $('#mtoDays').style.display = e.target.value === 'yes' ? '' : 'none'; };
  drawStock();

  view.querySelectorAll('.rshow input').forEach(c => c.onchange = () => view.querySelector(`[data-rp="${c.name.slice(5)}"]`).classList.toggle('off', !c.checked));
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    if (!f.name.value.trim()) { toast('Poné un nombre al producto'); f.name.focus(); return; }
    const val = k => (f[k] ? f[k].value : (st[k] ?? ''));
    if (useVariants) { document.activeElement && document.activeElement.blur(); rebuild(); if (!st.variants.length) { toast('Agregá al menos un talle o un color'); return; } }
    const badOpt = st.options.find(o => (o.name.trim() && !String(o.values).trim()) || (!o.name.trim() && String(o.values).trim()));
    if (badOpt) { toast('Cada característica necesita nombre y opciones'); return; }
    const shown = r => !f['show_' + r] || f['show_' + r].checked;
    if (!REGIONS_ON.some(shown)) { toast('Marcá al menos una región donde mostrar el producto'); return; }
    for (const r of REGIONS_ON) if (shown(r) && !(Number(val(r === 'ar' ? 'price_ar' : 'price')) > 0)) { toast(`Poné el precio para ${RG[r].name} (o destildá esa región)`); f[r === 'ar' ? 'price_ar' : 'price'].focus(); return; }
    for (const r of REGIONS_ON) { const pr = val(r === 'ar' ? 'price_ar' : 'price'), cp = val(r === 'ar' ? 'compare_price_ar' : 'compare_price');
      if (cp && Number(cp) <= Number(pr)) { toast(`El precio anterior (${RG[r].name}) tiene que ser mayor al precio`); return; } }
    const body = {
      name: f.name.value, description: f.description.value, price: val('price'), compare_price: val('compare_price'), price_ar: val('price_ar'), compare_price_ar: val('compare_price_ar'),
      show_eu: f.show_eu ? f.show_eu.checked : st.show_eu !== false, show_ar: f.show_ar ? f.show_ar.checked : st.show_ar !== false,
      category_id: f.category_id.value, sku: f.sku.value, visible: f.visible.checked, featured: f.featured.checked, mto_mode: f.mto_mode.value, mto_days: f.mto_days.value,
      promo_ids: [...document.querySelectorAll('#pf [name=promo_ids]:checked')].map(x => Number(x.value)),
      options: st.options.map(o => ({ name: o.name.trim(), values: String(o.values).split(',').map(v => v.trim()).filter(Boolean) })).filter(o => o.name && o.values.length),
      size_chart_id: f.size_chart_id.value, custom_size: f.custom_size.checked, fit_type: f.fit_type.value, ask_measures: f.ask_measures.checked,
      images: st.images, variants: useVariants ? st.variants : [], colors: useVariants ? st.colors.filter(c => c.name.trim()) : [], stock: useVariants ? null : st.stock, stock_ar: useVariants ? null : st.stock_ar,
    };
    $('#saveBtn').disabled = true;
    try {
      const r = await api('/api/admin/products' + (isNew ? '' : '/' + id), { method: isNew ? 'POST' : 'PUT', body });
      toast(isNew ? 'Producto creado ✓' : 'Cambios guardados ✓');
      location.hash = isNew ? '#/productos' : '#/productos/' + r.id;
      if (!isNew) route();
    } catch (ex) { toast(ex.message); }
    $('#saveBtn') && ($('#saveBtn').disabled = false);
  };
}

// ---------- Inventario ----------
async function inventory() {
  setNav('inventario', '<a href="#/productos">Productos</a> / Inventario');
  const list = await api('/api/admin/products');
  const SK = { eu: 'stock', ar: 'stock_ar' }, two = REGIONS_ON.length > 1;
  const inp = (p, v, r) => `<td><input type="number" min="0" style="width:90px;padding:8px;border:1px solid var(--line);border-radius:8px" data-p="${p.id}" data-v="${v._single ? '' : esc(v.name)}" data-k="${SK[r]}" value="${v[SK[r]] ?? ''}" placeholder="∞"></td>`;
  view.innerHTML = `<div class="ph"><h1>Inventario</h1><button class="btn primary" id="saveInv">Guardar stock</button></div>
    <div class="tablewrap"><table><thead><tr><th>Producto</th><th>Talle</th>${REGIONS_ON.map(r => `<th>Stock${two ? ' ' + RG[r].name : ''}</th>`).join('')}</tr></thead><tbody>
    ${list.map(p => (p.variants.length ? p.variants : [{ name: '—', stock: p.stock, stock_ar: p.stock_ar, _single: true }]).map((v, i) => `<tr>
      <td>${i === 0 ? `<div class="pname"><img class="thumb" src="${esc(p.images[0] || '/img/logo.png')}" alt="">${esc(p.name)}</div>` : ''}</td>
      <td>${esc(v.name)}</td>${REGIONS_ON.map(r => inp(p, v, r)).join('')}</tr>`).join('')).join('')}
    </tbody></table>${list.length ? '' : '<div class="empty">No hay productos.</div>'}</div>`;
  $('#saveInv').onclick = async () => {
    const changed = new Set();
    view.querySelectorAll('input[data-p]').forEach(i => {
      const p = list.find(x => x.id == i.dataset.p), k = i.dataset.k;
      const val = i.value === '' ? null : Number(i.value);
      const t = i.dataset.v ? p.variants.find(x => x.name === i.dataset.v) : p;
      if ((t[k] ?? null) !== val) { t[k] = val; changed.add(p); }
    });
    for (const p of changed) await api('/api/admin/products/' + p.id, { method: 'PUT', body: { ...p, slug: p.slug } });
    toast(changed.size ? `Stock actualizado (${changed.size} productos) ✓` : 'No hubo cambios');
  };
}

// ---------- Categorías ----------
async function categories() {
  setNav('categorias', '<a href="#/productos">Productos</a> / Categorías');
  const cats = await api('/api/admin/categories');
  const tops = cats.filter(c => !c.parent_id);
  const parentSel = (c, id = '') => `<select ${id ? `id="${id}"` : `data-parent="${c.id}"`} class="catsel"><option value="">Principal (en el menú)</option>${tops.filter(t => !c || t.id !== c.id).map(t => `<option value="${t.id}" ${c && c.parent_id === t.id ? 'selected' : ''}>Dentro de ${esc(t.name)}</option>`).join('')}</select>`;
  view.innerHTML = `<div class="ph"><h1>Categorías</h1></div>
    <div class="card"><form id="cf" class="catform"><input id="cn" placeholder="Nueva categoría (ej: Faldas)">${parentSel(null, 'cp')}<button class="btn primary">Agregar</button></form>
      <div class="hint" style="margin-top:10px">Las <b>principales</b> aparecen en el menú de la tienda. Las que están <b>dentro de</b> otra se despliegan adentro (por ejemplo, Colección 2026 › Tops). "New In" y "Gift Card" aparecen solos.</div></div>
    <div class="tablewrap"><table><thead><tr><th>Nombre</th><th>Ubicación</th><th>Productos</th><th></th></tr></thead><tbody>
    ${catTree(cats).map(c => `<tr><td style="${c.parent_id ? 'padding-left:34px' : ''}">${c.parent_id ? '<span class="muted">↳ </span>' : ''}<input value="${esc(c.name)}" data-id="${c.id}" style="padding:8px 10px;border:1px solid transparent;border-radius:8px;width:100%;max-width:280px;${c.parent_id ? '' : 'font-weight:600'}" onfocus="this.style.borderColor='var(--line)'" onblur="this.style.borderColor='transparent'"></td>
      <td>${cats.some(k => k.parent_id === c.id) ? '<span class="muted" style="font-size:13px">Principal · tiene subcategorías</span>' : parentSel(c)}</td><td>${c.count}</td>
      <td style="text-align:right"><button class="btn sm danger" data-del="${c.id}">Borrar</button></td></tr>`).join('')}
    </tbody></table>${cats.length ? '' : '<div class="empty">Todavía no hay categorías.</div>'}</div>`;
  $('#cf').onsubmit = async e => { e.preventDefault(); if (!$('#cn').value.trim()) return; await api('/api/admin/categories', { method: 'POST', body: { name: $('#cn').value, parent_id: $('#cp').value } }); toast('Categoría creada'); categories(); };
  view.querySelectorAll('input[data-id]').forEach(i => i.onchange = async () => { await api('/api/admin/categories/' + i.dataset.id, { method: 'PUT', body: { name: i.value } }); toast('Nombre actualizado'); });
  view.querySelectorAll('[data-parent]').forEach(sel => sel.onchange = async () => {
    const c = cats.find(x => x.id === Number(sel.dataset.parent));
    try { await api('/api/admin/categories/' + c.id, { method: 'PUT', body: { name: c.name, parent_id: sel.value } }); toast('Ubicación actualizada'); } catch (ex) { toast(ex.message); }
    categories();
  });
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!await confirmBox('¿Borrar categoría?', 'Los productos de esta categoría quedan sin categoría (no se borran). Si tiene subcategorías, pasan a ser principales.', 'Borrar', true)) return;
    await api('/api/admin/categories/' + b.dataset.del, { method: 'DELETE' }); categories();
  });
}

// ---------- Gift cards ----------
const GSTATE = { activa: ['Activa', 'ok'], pendiente: ['Falta el pago', 'warn'], usada: ['Usada', 'neutral'], anulada: ['Anulada', 'bad'] };
async function giftcards() {
  setNav('giftcards', 'Gift cards');
  const list = await api('/api/admin/giftcards');
  const regs = REGIONS_ON;
  view.innerHTML = `<div class="ph"><h1>Gift cards</h1></div>
    <div class="card"><h2>Crear una gift card a mano <small>Para regalar, un sorteo o un cambio</small></h2>
      <form id="gf" class="catform">
        ${regs.length > 1 ? `<select id="gr">${regs.map(r => `<option value="${r}">${RG[r].name} (${RG[r].currency})</option>`).join('')}</select>` : `<input type="hidden" id="gr" value="${regs[0]}">`}
        <input id="ga" type="number" min="1" step="any" placeholder="Monto" style="max-width:130px"><input id="gt" placeholder="Para (nombre, opcional)"><button class="btn primary">Crear</button>
      </form>
      <div class="hint" style="margin-top:10px">Las que se compran en la tienda aparecen solas acá y se activan cuando marcás el pago de esa venta como recibido. Los montos que se ofrecen se cambian en Configuración.</div></div>
    <div class="tablewrap"><table><thead><tr><th>Código</th><th>Estado</th><th>Saldo</th><th class="hide-m">Para</th><th class="hide-m">Origen</th><th></th></tr></thead><tbody>
    ${list.map(g => `<tr><td><b style="font-family:ui-monospace,monospace;letter-spacing:.04em">${esc(g.code)}</b> ${regs.length > 1 ? rtag(g.region) : ''}</td>
      <td>${tag(GSTATE[g.state])}</td>
      <td class="num">${money(g.balance, g.currency)} <span class="muted" style="font-size:12px">de ${money(g.amount, g.currency)}</span></td>
      <td class="hide-m">${esc(g.to || '—')}</td>
      <td class="hide-m">${g.order_number ? `<a href="#/ventas?q=${g.order_number}" style="text-decoration:underline">Venta #${g.order_number}</a>` : 'Creada a mano'}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn sm" data-copy="${esc(g.code)}">Copiar</button> <button class="btn sm danger" data-gdel="${esc(g.code)}">Borrar</button></td></tr>`).join('')}
    </tbody></table>${list.length ? '' : '<div class="empty">Todavía no hay gift cards.</div>'}</div>`;
  $('#gf').onsubmit = async e => {
    e.preventDefault();
    try { const g = await api('/api/admin/giftcards', { method: 'POST', body: { region: $('#gr').value, amount: $('#ga').value, to: $('#gt').value } }); toast('Gift card creada: ' + g.code); giftcards(); } catch (ex) { toast(ex.message); }
  };
  view.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Código copiado'); } catch { toast(b.dataset.copy); } });
  view.querySelectorAll('[data-gdel]').forEach(b => b.onclick = async () => {
    if (!await confirmBox('¿Borrar gift card?', 'El código deja de funcionar en la tienda.', 'Borrar', true)) return;
    await api('/api/admin/giftcards/' + encodeURIComponent(b.dataset.gdel), { method: 'DELETE' }); giftcards();
  });
}

// ---------- Promociones ----------
const promoKind = x => x.type === '2x1' ? '2x1' : `${x.value}% de descuento`;
const promoScope = (x, cats, prods) => x.scope === 'all' ? 'Toda la tienda'
  : x.scope === 'categories' ? x.category_ids.map(c => (cats.find(k => k.id === c) || {}).name).filter(Boolean).join(', ')
  : `${x.product_ids.length} prenda${x.product_ids.length === 1 ? '' : 's'}: ` + x.product_ids.map(pid => (prods.find(k => k.id === pid) || {}).name).filter(Boolean).slice(0, 3).join(', ') + (x.product_ids.length > 3 ? '…' : '');
const promoWhen = x => {
  const t = new Date().toISOString().slice(0, 10);
  if (!x.active) return ['Pausada', 'neutral'];
  if (x.ends && x.ends < t) return ['Terminada', 'neutral'];
  if (x.starts && x.starts > t) return ['Programada', 'warn'];
  return ['Activa', 'ok'];
};
async function promos() {
  setNav('promos', 'Promociones');
  const [list, cats, prods] = await Promise.all([api('/api/admin/promos'), api('/api/admin/categories'), api('/api/admin/products')]);
  view.innerHTML = `<div class="ph"><h1>Promociones</h1><a class="btn primary" href="#/promos/nueva">+ Nueva promoción</a></div>
    <div class="card"><div class="hint" style="margin:0">Un <b>descuento %</b> baja el precio y se ve tachado en la tienda. En el <b>2x1</b>, llevando 2 prendas de la promo se cobra siempre la más cara y la otra sale gratis (con 4 prendas, se pagan las 2 más caras). Si a una prenda le tocan dos promos, gana el % más alto; no se acumulan.</div></div>
    <div class="tablewrap"><table><thead><tr><th>Promoción</th><th>Tipo</th><th class="hide-m">Aplica a</th>${REGIONS_ON.length > 1 ? '<th class="hide-m">Región</th>' : ''}<th>Estado</th><th></th></tr></thead><tbody>
    ${list.map(x => `<tr class="click" data-open="${x.id}"><td><b>${esc(x.name)}</b>${x.starts || x.ends ? `<div class="muted" style="font-size:12px">${x.starts ? 'Desde ' + x.starts : ''}${x.starts && x.ends ? ' · ' : ''}${x.ends ? 'Hasta ' + x.ends : ''}</div>` : ''}</td>
      <td>${promoKind(x)}</td><td class="hide-m">${esc(promoScope(x, cats, prods))}</td>
      ${REGIONS_ON.length > 1 ? `<td class="hide-m">${x.region === 'all' ? 'Las dos' : RG[x.region].name}</td>` : ''}
      <td>${tag(promoWhen(x))}</td>
      <td style="text-align:right;white-space:nowrap"><label class="switch" title="Activar o pausar" onclick="event.stopPropagation()"><input type="checkbox" data-act="${x.id}" ${x.active ? 'checked' : ''}><span></span></label></td></tr>`).join('')}
    </tbody></table>${list.length ? '' : '<div class="empty">Todavía no hay promociones. Creá la primera con “Nueva promoción”.</div>'}</div>`;
  view.querySelectorAll('[data-open]').forEach(r => r.onclick = () => { location.hash = '#/promos/' + r.dataset.open; });
  view.querySelectorAll('[data-act]').forEach(c => c.onchange = async () => { await api('/api/admin/promos/' + c.dataset.act, { method: 'PATCH', body: { active: c.checked } }); toast(c.checked ? 'Promoción activada' : 'Promoción pausada'); promos(); });
}
async function promoForm(id) {
  const isNew = id === 'nueva';
  setNav('promos', `<a href="#/promos">Promociones</a> / ${isNew ? 'Nueva' : 'Editar'}`);
  const [x, cats, prods] = await Promise.all([isNew ? Promise.resolve(null) : api('/api/admin/promos/' + id), api('/api/admin/categories'), api('/api/admin/products')]);
  const st = x || { name: '', type: 'pct', value: 20, scope: 'all', category_ids: [], product_ids: [], region: 'all', starts: '', ends: '', active: true };
  view.innerHTML = `<div class="ph"><h1>${isNew ? 'Nueva promoción' : esc(st.name)}</h1></div>
    <form id="prf" class="form" novalidate>
      <div>
        <div class="card"><h2>Tipo de promoción</h2>
          <div class="seg" id="ptype"><button type="button" data-t="pct">Descuento %</button><button type="button" data-t="2x1">2x1</button></div>
          <div class="f-row" style="margin-top:14px">
            <div class="f" id="pvalWrap"><label>Porcentaje de descuento</label><input name="value" type="number" min="1" max="90" value="${st.value || 20}"></div>
            <div class="f"><label>Nombre que ve la clienta</label><input name="name" maxlength="60" value="${esc(st.name)}" placeholder="Ej: Hot Sale, Navidad, 2x1 Tops"></div>
          </div>
          <div class="hint" id="ptypeHint"></div>
        </div>
        <div class="card"><h2>¿Qué entra en la promo?</h2>
          <div class="seg" id="pscope"><button type="button" data-s="all">Toda la tienda</button><button type="button" data-s="categories">Por sección</button><button type="button" data-s="products">Prenda por prenda</button></div>
          <div id="pcats" style="margin-top:14px">${catTree(cats).map(c => `<label class="pcheck"><input type="checkbox" name="category_ids" value="${c.id}" ${st.category_ids.includes(c.id) ? 'checked' : ''}> <span>${esc(catLabel(cats, c))}</span></label>`).join('')}
            <div class="hint">Si elegís una sección principal (por ejemplo Colección 2026), entran también todas sus subsecciones.</div></div>
          <div id="pprods" style="margin-top:14px"><input id="pq" placeholder="Buscar prenda…" style="margin-bottom:10px">
            <div class="plist">${prods.map(p => `<label class="pcheck" data-n="${esc(p.name.toLowerCase())}"><input type="checkbox" name="product_ids" value="${p.id}" ${st.product_ids.includes(p.id) ? 'checked' : ''}> ${p.images && p.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : ''}<span>${esc(p.name)}<br><span class="muted" style="font-size:12px">${esc(p.category_name || 'Sin categoría')}</span></span></label>`).join('')}</div>
            <div class="hint">También podés sumar una prenda desde su ficha, en el recuadro “Promociones”.</div></div>
        </div>
      </div>
      <div>
        <div class="card"><h2>Cuándo y dónde</h2>
          <div class="check"><span>Activa</span><label class="switch"><input type="checkbox" name="active" ${st.active ? 'checked' : ''}><span></span></label></div>
          ${REGIONS_ON.length > 1 ? `<div class="f" style="margin-top:12px"><label>Región</label><select name="region"><option value="all" ${st.region === 'all' ? 'selected' : ''}>Argentina y Europa</option>${REGIONS_ON.map(r => `<option value="${r}" ${st.region === r ? 'selected' : ''}>Solo ${RG[r].name}</option>`).join('')}</select></div>` : `<input type="hidden" name="region" value="all">`}
          <div class="f-row" style="margin-top:12px"><div class="f"><label>Desde (opcional)</label><input type="date" name="starts" value="${esc(st.starts)}"></div><div class="f"><label>Hasta (opcional)</label><input type="date" name="ends" value="${esc(st.ends)}"></div></div>
          <div class="hint">Sin fechas, dura hasta que la pauses. Con fechas, arranca y termina sola.</div>
        </div>
      </div>
      <div class="savebar" style="grid-column:1/-1">
        ${isNew ? '' : '<button type="button" class="btn danger" id="pdel" style="margin-right:auto">Borrar</button>'}
        <a class="btn" href="#/promos">Cancelar</a>
        <button class="btn primary" id="psave">${isNew ? 'Crear promoción' : 'Guardar cambios'}</button>
      </div>
    </form>`;
  const f = $('#prf');
  const draw = () => {
    $('#ptype').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === st.type));
    $('#pscope').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === st.scope));
    $('#pvalWrap').style.display = st.type === 'pct' ? '' : 'none';
    $('#ptypeHint').innerHTML = st.type === '2x1' ? 'Llevando 2 prendas de la promo, se cobra la más cara y la más barata sale gratis. Con 3, se paga la más cara y la tercera; con 4, las 2 más caras.' : 'El precio baja en la tienda y se muestra el precio original tachado.';
    $('#pcats').style.display = st.scope === 'categories' ? '' : 'none';
    $('#pprods').style.display = st.scope === 'products' ? '' : 'none';
  };
  $('#ptype').querySelectorAll('button').forEach(b => b.onclick = () => { st.type = b.dataset.t; draw(); });
  $('#pscope').querySelectorAll('button').forEach(b => b.onclick = () => { st.scope = b.dataset.s; draw(); });
  $('#pq').oninput = () => { const q = $('#pq').value.trim().toLowerCase(); view.querySelectorAll('.plist .pcheck').forEach(l => { l.style.display = !q || l.dataset.n.includes(q) ? '' : 'none'; }); };
  draw();
  f.onsubmit = async e => {
    e.preventDefault();
    const el = f.elements, ids = n => [...f.querySelectorAll(`[name=${n}]:checked`)].map(i => Number(i.value));
    const body = { name: el.name.value, type: st.type, value: el.value.value, scope: st.scope, category_ids: ids('category_ids'), product_ids: ids('product_ids'), region: el.region.value, starts: el.starts.value, ends: el.ends.value, active: el.active.checked };
    $('#psave').disabled = true;
    try { await api('/api/admin/promos' + (isNew ? '' : '/' + id), { method: isNew ? 'POST' : 'PUT', body }); toast(isNew ? 'Promoción creada ✓' : 'Cambios guardados ✓'); location.hash = '#/promos'; }
    catch (ex) { toast(ex.message); $('#psave').disabled = false; }
  };
  if ($('#pdel')) $('#pdel').onclick = async () => {
    if (!await confirmBox('¿Borrar la promoción?', 'Deja de aplicarse en la tienda. Las ventas ya hechas no cambian.', 'Borrar', true)) return;
    await api('/api/admin/promos/' + id, { method: 'DELETE' }); toast('Promoción borrada'); location.hash = '#/promos';
  };
}

// ---------- Ventas ----------
async function orders() {
  setNav('ventas', 'Ventas');
  const list = await api('/api/admin/orders');
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  let filter = params.get('f') || 'abiertas';
  const FILTERS = {
    abiertas: ['Abiertas', o => o.status === 'abierta'],
    pendiente: ['Pago pendiente', o => o.status === 'abierta' && o.payment_status === 'pendiente'],
    enviar: ['Por enviar', o => o.status === 'abierta' && o.payment_status === 'pagado' && ['sin_preparar', 'preparado'].includes(o.shipping_status)],
    archivadas: ['Archivadas', o => o.status === 'archivada'],
    canceladas: ['Canceladas', o => o.status === 'cancelada'],
    todas: ['Todas', () => true],
  };
  view.innerHTML = `<div class="ph"><h1>Ventas</h1><button class="btn" id="csv">Exportar CSV</button></div>
    <div class="tablewrap">
      <div class="tabs">${Object.entries(FILTERS).map(([k, [l, fn]]) => `<button data-f="${k}">${l} (${list.filter(fn).length})</button>`).join('')}</div>
      <div class="filters"><input id="q" placeholder="Buscar por número, nombre, email o teléfono"></div>
      <div id="olist"></div>
    </div>`;
  const draw = () => {
    view.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('active', b.dataset.f === filter));
    const q = $('#q').value.toLowerCase();
    const rows = list.filter(FILTERS[filter][1]).filter(o => !q || [o.number, o.customer_name, o.customer_email, o.customer_phone].join(' ').toLowerCase().includes(q));
    $('#olist').innerHTML = rows.length ? `<table><thead><tr><th>Venta</th><th>Fecha</th><th>Cliente</th><th>Total</th><th class="hide-m">Productos</th><th>Pago</th><th class="hide-m">Envío</th></tr></thead><tbody>
      ${rows.map(o => `<tr class="click" onclick="location.hash='#/ventas/${o.id}'">
        <td><b>#${o.number}</b> ${REGIONS_ON.length > 1 ? rtag(o.region) : ''}</td><td class="num muted">${fdate(o.created_at, o.region || 'eu')}</td><td>${esc(o.customer_name)}</td><td class="num">${money(o.total, o.currency)}</td>
        <td class="hide-m">${o.items.reduce((a, i) => a + i.qty, 0)} u.${o.items.some(i => i.made_to_order) ? ' <span class="tag warn">Encargo</span>' : ''}</td>
        <td>${o.status === 'cancelada' ? tag(['Cancelada', 'bad']) : tag(PAY[o.payment_status])}</td>
        <td class="hide-m">${o.shipping_method === 'digital' ? tag(['Digital', 'neutral']) : o.shipping_method === 'recogida' ? tag(o.shipping_status === 'entregado' ? ['Recogido', 'ok'] : ['Recogida', 'neutral']) : tag(SHIP[o.shipping_status] || ['—', 'neutral'])}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty"><b>${list.length ? 'No hay ventas en esta vista' : 'Todavía no hay ventas'}</b>${list.length ? '' : 'Compartí tu tienda para recibir las primeras 🙌'}</div>`;
  };
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; draw(); });
  $('#q').oninput = draw;
  $('#csv').onclick = () => {
    const head = ['Número', 'Región', 'Moneda', 'Fecha', 'Cliente', 'Email', 'Teléfono', 'DNI', 'Entrega', 'Dirección', 'Ciudad', 'Provincia', 'CP', 'Pago', 'Estado pago', 'Estado envío', 'Estado', 'Productos', 'Envío', 'Total'];
    const rows = list.map(o => [o.number, RG[o.region || 'eu'].name, o.currency, o.created_at, o.customer_name, o.customer_email, o.customer_phone, o.customer_dni, o.shipping_method, o.address, o.city, o.province, o.zip, PM[o.payment_method], o.payment_status, o.shipping_status, o.status,
      o.items.map(i => `${i.qty}x ${i.name}${i.variant ? ' (' + i.variant + ')' : ''}`).join(' | '), o.shipping_cost, o.total]);
    const csv = [head, ...rows].map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'ventas-juana-love.csv'; a.click();
  };
  draw();
}

async function orderDetail(id) {
  const o = await api('/api/admin/orders/' + id);
  setNav('ventas', `<a href="#/ventas">Ventas</a> / #${o.number}`);
  const m = n => money(n, o.currency);
  const phone = String(o.customer_phone || '').replace(/\D/g, '');
  // Número para WhatsApp. España: 9 cifras (6/7/9...) → 34. Argentina: 10 cifras (11 1234 5678) → 549. Con 00 o + delante, se respeta.
  let waNum = phone.replace(/^00/, '');
  if (o.region === 'ar') { waNum = waNum.replace(/^0/, '').replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2'); if (waNum.length === 10) waNum = '549' + waNum; else if (/^54(?!9)/.test(waNum)) waNum = '549' + waNum.slice(2); }
  else if (waNum.length === 9 && /^[679]/.test(waNum)) waNum = '34' + waNum;
  const wa = msg => `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`;
  const first = (o.customer_name || '').split(' ')[0];
  const cancelled = o.status === 'cancelada';
  view.innerHTML = `
    <div class="ph"><h1>Venta #${o.number} ${cancelled ? tag(['Cancelada', 'bad']) : ''}</h1>
      <div class="actions">${!cancelled ? `<button class="btn" data-set='{"status":"${o.status === 'archivada' ? 'abierta' : 'archivada'}"}'>${o.status === 'archivada' ? 'Desarchivar' : 'Archivar'}</button><button class="btn danger" id="cancel">Cancelar venta</button>` : ''}</div></div>
    <p class="muted" style="margin:-12px 0 18px">${fdate(o.created_at, o.region || 'eu')} · ${RG[o.region || 'eu'].name}</p>
    <div class="two">
      <div>
        <div class="card order-items"><h2>Productos</h2>
          ${o.items.map(i => `<div class="it">${i.gift ? '<div class="thumb gthumb">GIFT</div>' : `<img class="thumb" src="${esc(i.image || '/img/logo.png')}" alt="">`}<div>${esc(i.name)}${i.promo ? ` <span class="tag info">${esc(i.promo)}${i.list_price ? ` · antes ${m(i.list_price)}` : ''}</span>` : ''}${i.gift ? `<div style="margin:4px 0"><b style="font-family:ui-monospace,monospace">${esc(i.gift_code)}</b> ${o.payment_status === 'pagado' && !cancelled ? tag(['Activa', 'ok']) : cancelled ? tag(['Anulada', 'bad']) : tag(['Se activa al marcar el pago', 'warn'])}</div>${i.gift_to ? `<div class="muted" style="font-size:13px">Para: ${esc(i.gift_to)}${i.gift_email ? ' · ' + esc(i.gift_email) : ''}</div>` : ''}${i.gift_message ? `<div class="muted" style="font-size:13px">Mensaje: “${esc(i.gift_message)}”</div>` : ''}` : ''}${i.variant ? `<div class="muted" style="font-size:13px">${i.variant.includes(' / ') ? 'Color / talle' : 'Variante'}: ${esc(i.variant)}</div>` : ''}${(i.options || []).map(x => `<div class="muted" style="font-size:13px">${esc(x.name)}: <b style="color:var(--text)">${esc(x.value)}</b></div>`).join('')}${!i.measures && i.custom ? `<div class="measures"><b>✎ A medida</b> · <span class="tag warn">Sin medidas todavía: pedíselas por WhatsApp</span></div>` : i.measures ? `<div class="measures"><b>${i.custom ? '✎ A medida' : 'Medidas'}</b>${i.measures.values.length ? ' · ' + i.measures.values.map(x => `${esc(x.name)}: <b>${esc(x.value)}${x.unit ? ' ' + esc(x.unit) : ''}</b>`).join(' · ') : ''}${i.measures.fit ? ` · Calce: <b>${esc(i.measures.fit)}</b>` : ''}${i.measures.recommended ? ` · Talle sugerido: <b>${esc(i.measures.recommended)}</b>` : ''}${i.measures.whatsapp ? '<div style="margin-top:3px"><span class="tag warn">Manda las medidas por WhatsApp</span></div>' : ''}${i.measures.note ? `<div style="margin-top:3px">“${esc(i.measures.note)}”</div>` : ''}</div>` : ''}${i.made_to_order ? `<div style="margin:3px 0"><span class="tag warn">Por encargo${i.mto_days ? ' · ' + esc(i.mto_days) : ''}</span></div>` : ''}<div class="muted" style="font-size:13px">${i.qty} × ${m(i.price)}</div></div><span class="num">${m(i.qty * i.price)}</span></div>`).join('')}
          <div style="margin-top:12px">
            <div class="kv"><span class="muted">Subtotal</span><span class="num">${m(o.subtotal)}</span></div>
            ${(o.promo_lines || []).map(l => `<div class="kv"><span class="muted">Promo ${esc(l.name)}</span><span class="num">−${m(l.amount)}</span></div>`).join('')}
            ${o.discount ? `<div class="kv"><span class="muted">Descuento transferencia</span><span class="num">−${m(o.discount)}</span></div>` : ''}
            ${o.shipping_method === 'digital' ? '' : `<div class="kv"><span class="muted">Envío</span><span class="num">${o.shipping_cost ? m(o.shipping_cost) : 'Gratis'}</span></div>`}
            ${o.gift_applied ? `<div class="kv"><span class="muted">Pagado con gift card ${esc(o.gift_code)}</span><span class="num">−${m(o.gift_applied)}</span></div>` : ''}
            <div class="kv total"><span>Total</span><span class="num">${m(o.total)}</span></div>
          </div>
        </div>
        <div class="card"><h2>Pago ${tag(PAY[o.payment_status])}</h2>
          <p>Medio: <b>${PM[o.payment_method] || esc(o.payment_method)}</b></p>
          ${o.paypal_capture_id ? `<p class="muted" style="font-size:13px">ID de pago PayPal: ${esc(o.paypal_capture_id)}</p>` : ''}
          ${o.payment_method === 'paypal' && o.payment_status !== 'pagado' ? '<p class="muted" style="font-size:13px">La clienta todavía no completó el pago en PayPal. Si no lo hace, podés cancelar la venta para liberar el stock.</p>' : ''}
          ${!cancelled ? `<div class="steps">
            ${o.payment_status !== 'pagado' ? `<button class="btn primary" data-set='{"payment_status":"pagado"}'>✓ Marcar pago como recibido</button>` : `<button class="btn" data-set='{"payment_status":"pendiente"}'>Volver a pendiente</button>`}
            ${o.payment_status === 'pagado' ? `<button class="btn" data-set='{"payment_status":"reembolsado"}'>Marcar reembolsado</button>` : ''}
          </div>` : ''}
        </div>
        ${o.shipping_method === 'digital' ? `<div class="card"><h2>Entrega digital</h2><p class="info-line">Solo gift cards: no hay nada que enviar. Cuando el pago esté recibido, mandá el código a la clienta.</p></div>` : ''}
        <div class="card" ${o.shipping_method === 'digital' ? 'style="display:none"' : ''}><h2>${o.shipping_method === 'recogida' ? (o.region === 'ar' ? 'Retiro en persona' : 'Recogida en persona') : 'Envío'} ${tag(SHIP[o.shipping_status] || ['—', 'neutral'])}</h2>
          ${o.shipping_method === 'envio' ? `<p class="info-line">${esc(o.address)}<br>${esc(o.city)}, ${esc(o.province)} (${esc(o.zip)})</p>` : '<p class="info-line">Retira personalmente</p>'}
          ${!cancelled ? `<div class="steps">
            ${o.shipping_status === 'sin_preparar' ? `<button class="btn" data-set='{"shipping_status":"preparado"}'>Marcar como preparado</button>` : ''}
            ${o.shipping_method === 'envio' && ['sin_preparar', 'preparado'].includes(o.shipping_status) ? `<button class="btn primary" data-set='{"shipping_status":"enviado"}'>Marcar como enviado</button>` : ''}
            ${o.shipping_status !== 'entregado' ? `<button class="btn" data-set='{"shipping_status":"entregado"}'>Marcar como ${o.shipping_method === 'recogida' ? 'recogido' : 'entregado'}</button>` : `<button class="btn" data-set='{"shipping_status":"sin_preparar"}'>Reiniciar estado</button>`}
          </div>` : ''}
        </div>
      </div>
      <div>
        <div class="card"><h2>Cliente</h2>
          <p class="info-line"><b>${esc(o.customer_name)}</b></p>
          <p class="info-line"><a href="mailto:${esc(o.customer_email)}">${esc(o.customer_email)}</a></p>
          <p class="info-line">${esc(o.customer_phone)}</p>
          ${o.customer_dni ? `<p class="info-line muted">DNI ${esc(o.customer_dni)}</p>` : ''}
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">
            <a class="btn" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Te escribo de Juana Love por tu compra #${o.number} 💛`)}">Escribir por WhatsApp</a>
            ${o.payment_status === 'pagado' && !cancelled && o.items.some(i => i.gift) ? `<a class="btn primary" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Acá está tu gift card de Juana Love 🎁\n\n` + o.items.filter(i => i.gift).map(i => `${i.gift_to ? 'Para ' + i.gift_to + ': ' : ''}${i.gift_code} · ${m(i.price)}${i.gift_message ? '\n“' + i.gift_message + '”' : ''}`).join('\n\n') + `\n\nSe usa en la tienda poniendo el código al finalizar la compra. Si sobra saldo, queda para la próxima 💛`)}">Enviar gift card por WhatsApp</a>` : ''}
            ${o.payment_status === 'pagado' ? `<a class="btn" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Recibimos tu pago de la compra #${o.number}. ¡Gracias! Ya estamos preparando tu pedido 🧶`)}">Avisar pago recibido</a>` : `<a class="btn" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Te recuerdo que tu compra #${o.number} por ${m(o.total)} está pendiente de pago. Cualquier duda escribime 💛`)}">Recordar pago</a>`}
            ${o.shipping_status === 'enviado' ? `<a class="btn" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Tu pedido #${o.number} ya fue despachado 📦. Número de seguimiento: `)}">Enviar seguimiento</a>` : ''}
          </div>
        </div>
        ${o.notes ? `<div class="card"><h2>Nota del cliente</h2><p>${esc(o.notes)}</p></div>` : ''}
        <div class="card"><h2>Notas internas</h2>
          <div class="f"><textarea id="inotes" style="min-height:90px" placeholder="Ej: número de seguimiento, pedido especial…">${esc(o.internal_notes)}</textarea></div>
          <button class="btn sm" id="saveNotes" style="margin-top:8px">Guardar nota</button>
        </div>
      </div>
    </div>`;
  const patch = async body => { await api('/api/admin/orders/' + o.id, { method: 'PATCH', body }); toast('Venta actualizada ✓'); refreshBadge(); orderDetail(id); };
  view.querySelectorAll('[data-set]').forEach(b => b.onclick = () => patch(JSON.parse(b.dataset.set)));
  $('#cancel') && ($('#cancel').onclick = async () => { if (await confirmBox('¿Cancelar la venta?', 'Los productos vuelven al stock automáticamente.', 'Cancelar venta', true)) patch({ status: 'cancelada' }); });
  $('#saveNotes').onclick = async () => { await api('/api/admin/orders/' + o.id, { method: 'PATCH', body: { internal_notes: $('#inotes').value } }); toast('Nota guardada'); };
}

// ---------- Clientes ----------
// ---------- Tablas de talles ----------
async function sizecharts() {
  setNav('talles', 'Tablas de talles');
  const list = await api('/api/admin/sizecharts');
  view.innerHTML = `<div class="ph"><h1>Tablas de talles</h1><div class="actions"><a class="btn primary" href="#/talles/nueva">+ Nueva tabla</a></div></div>
    <div class="tablewrap">${list.length ? `<table><thead><tr><th>Nombre</th><th>Talles</th><th>Productos que la usan</th></tr></thead><tbody>
      ${list.map(c => `<tr class="click" onclick="location.hash='#/talles/${c.id}'"><td><b>${esc(c.name)}</b><div class="muted" style="font-size:12px">${esc(c.columns.join(' · '))}</div></td><td>${esc(c.rows.map(r => r[0]).join(', ') || '—')}</td><td>${c.count}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty"><b>Todavía no hay tablas</b>Creá una y asignala a tus prendas desde cada producto.</div>'}</div>
    <p class="hint" style="margin-top:12px">Cada producto elige su tabla en "Tabla de talles y a medida". En la tienda aparece como link al lado de la talla.</p>`;
}
async function sizechartForm(id) {
  const isNew = id === 'nueva';
  setNav('talles', `<a href="#/talles">Tablas de talles</a> / ${isNew ? 'Nueva' : 'Editar'}`);
  const c = isNew ? { name: '', columns: ['Talle', 'Busto (cm)', 'Cintura (cm)', 'Cadera (cm)'], rows: [['S', '', '', ''], ['M', '', '', ''], ['L', '', '', '']], note: '' } : await api('/api/admin/sizecharts/' + id);
  view.innerHTML = `<div class="ph"><h1>${isNew ? 'Nueva tabla de talles' : esc(c.name)}</h1></div>
    <div class="card" style="max-width:900px"><div class="f"><label>Nombre (lo ve la clienta)</label><input id="scName" value="${esc(c.name)}" placeholder="Ej: Tops y vestidos"></div>
      <div class="sc-edit" id="scGrid"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm" id="scRow">+ Fila (talle)</button><button class="btn sm" id="scCol">+ Columna (medida)</button></div>
      <div class="hint" style="margin-top:8px">La primera columna es el talle. Las demás columnas son las medidas que se le piden a la clienta cuando elige "A medida".</div>
      <div class="f" style="margin-top:14px"><label>Nota debajo de la tabla</label><textarea id="scNote" placeholder="Ej: cómo medirse, qué hacer si estás entre dos talles…">${esc(c.note)}</textarea></div>
    </div>
    <div class="savebar">${isNew ? '' : '<button class="btn danger" id="scDel">Eliminar</button>'}<a class="btn" href="#/talles">Cancelar</a><button class="btn primary" id="scSave">${isNew ? 'Crear tabla' : 'Guardar cambios'}</button></div>`;
  const draw = () => {
    const n = c.columns.length;
    $('#scGrid').innerHTML = `<table><thead><tr>${c.columns.map((h, j) => `<th><input data-h="${j}" value="${esc(h)}">${j && n > 2 ? `<button class="x" data-dc="${j}" title="Quitar columna">×</button>` : ''}</th>`).join('')}<th></th></tr></thead><tbody>
      ${c.rows.map((r, i) => `<tr>${c.columns.map((_, j) => `<td><input data-r="${i}" data-c="${j}" value="${esc(r[j] || '')}" ${j ? 'placeholder="cm"' : 'placeholder="Ej: M"'}></td>`).join('')}<td><button class="x" data-dr="${i}" title="Quitar fila">×</button></td></tr>`).join('')}</tbody></table>`;
    $('#scGrid').querySelectorAll('[data-h]').forEach(i => i.oninput = () => c.columns[i.dataset.h] = i.value);
    $('#scGrid').querySelectorAll('[data-r]').forEach(i => i.oninput = () => c.rows[i.dataset.r][i.dataset.c] = i.value);
    $('#scGrid').querySelectorAll('[data-dc]').forEach(b => b.onclick = () => { c.columns.splice(+b.dataset.dc, 1); c.rows.forEach(r => r.splice(+b.dataset.dc, 1)); draw(); });
    $('#scGrid').querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { c.rows.splice(+b.dataset.dr, 1); draw(); });
  };
  $('#scRow').onclick = () => { c.rows.push(c.columns.map(() => '')); draw(); };
  $('#scCol').onclick = () => { if (c.columns.length >= 8) return toast('Máximo 8 columnas'); c.columns.push('Medida (cm)'); c.rows.forEach(r => r.push('')); draw(); };
  draw();
  $('#scSave').onclick = async () => {
    const body = { name: $('#scName').value, columns: c.columns, rows: c.rows, note: $('#scNote').value };
    if (!body.name.trim()) { toast('Poné un nombre a la tabla'); $('#scName').focus(); return; }
    try { await api('/api/admin/sizecharts' + (isNew ? '' : '/' + id), { method: isNew ? 'POST' : 'PUT', body }); toast('Tabla guardada ✓'); location.hash = '#/talles'; } catch (ex) { toast(ex.message); }
  };
  if ($('#scDel')) $('#scDel').onclick = async () => {
    if (!(await confirmBox('Eliminar tabla', `Los productos que la usan (${c.count || 0}) quedan sin tabla de talles.`, 'Eliminar', true))) return;
    await api('/api/admin/sizecharts/' + id, { method: 'DELETE' }); toast('Tabla eliminada'); location.hash = '#/talles';
  };
}

// ---------- Estadísticas ----------
async function stats(tab) {
  setNav('estadisticas', 'Estadísticas');
  if (tab === 'google') return statsGoogle();
  if (tab === 'canales') return statsChannels();
  let days = Number(localStorage.getItem('jl_stdays')) || 30;
  const load = async () => {
    const d = await api('/api/admin/stats?days=' + days), t = d.totals;
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
    const mins = sec => { if (!sec) return '—'; const m = Math.floor(sec / 60), s2 = Math.round(sec % 60); return m ? `${m} min ${s2} s` : `${s2} s`; };
    const nf = new Intl.NumberFormat('es-AR');
    const bars = (rows, label = '') => rows.length ? `<div class="hbars">${rows.map(([k, v]) => { const mx = rows[0][1] || 1; return `<div class="hb"><span class="hb-l">${esc(k)}</span><span class="hb-t"><i style="width:${Math.max(2, v / mx * 100)}%"></i></span><span class="hb-v">${nf.format(v)}</span></div>`; }).join('')}</div>` : `<p class="muted" style="font-size:13px">${label || 'Todavía sin datos.'}</p>`;
    const mx = Math.max(1, ...d.series.map(x => x.sessions));
    const fmtD = s => new Date(s + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
    const abandoned = t.add ? Math.max(0, 1 - t.orders / t.add) : 0;
    const funnel = [['Visitas', t.sessions], ['Agregaron al carrito', t.add], ['Empezaron el pago', t.checkout], ['Compraron', t.orders]];
    view.querySelector('#stBody').innerHTML = `
      <div class="stats">
        <div class="stat"><div class="l">Visitas</div><div class="v">${nf.format(t.sessions)}</div><div class="s">${nf.format(t.pv)} páginas vistas${t.returning ? ` · ${nf.format(t.returning)} volvieron` : ''}</div></div>
        <div class="stat"><div class="l">Tiempo promedio en la web</div><div class="v">${mins(t.sessions ? t.time / t.sessions : 0)}</div><div class="s">por visita</div></div>
        <div class="stat"><div class="l">Se fueron sin mirar nada más</div><div class="v">${t.sessions ? pct(t.sessions - t.engaged, t.sessions) : '—'}</div><div class="s">vieron una sola página</div></div>
        <div class="stat hl"><div class="l">Carritos abandonados</div><div class="v">${t.add ? Math.round(abandoned * 100) + '%' : '—'}</div><div class="s">${nf.format(Math.max(0, t.add - t.orders))} de ${nf.format(t.add)} no compraron</div></div>
      </div>
      <div class="card"><h2>Visitas por día <small>Pasá el mouse por las barras para ver el número</small></h2>
        <div class="vchart">${d.series.map(x => `<div class="vc" title="${fmtD(x.date)}: ${x.sessions} visitas · ${x.orders} ventas"><i style="height:${x.sessions / mx * 100}%"></i></div>`).join('')}</div>
        <div class="vaxis"><span>${fmtD(d.series[0].date)}</span><span>${fmtD(d.series[d.series.length - 1].date)}</span></div>
      </div>
      <div class="grid2c">
        <div class="card"><h2>Embudo de compra</h2>${funnel.map(([l, v], i) => `<div class="hb"><span class="hb-l">${l}</span><span class="hb-t"><i style="width:${t.sessions ? Math.max(2, v / t.sessions * 100) : 0}%"></i></span><span class="hb-v">${nf.format(v)}${i ? ` <small>${pct(v, t.sessions)}</small>` : ''}</span></div>`).join('')}
          <p class="hint" style="margin-top:10px">Conversión: <b>${pct(t.orders, t.sessions)}</b> de las visitas terminan en compra.</p></div>
        <div class="card"><h2>De dónde vienen</h2>${bars(d.src)}<p class="hint" style="margin-top:10px">Ventas por origen: ${d.sales_by_source.map(([k, v]) => `${esc(k)} ${v}`).join(' · ') || '—'}</p></div>
        <div class="card"><h2>País</h2>${bars(d.country)}</div>
        <div class="card"><h2>Ciudad</h2>${bars(d.city, 'Se completa con la tienda publicada en Netlify.')}</div>
        <div class="card"><h2>Dispositivo</h2>${bars(d.dev)}</div>
        <div class="card"><h2>Tienda elegida</h2>${bars(d.region.map(([k, v]) => [k === 'ar' ? 'Argentina' : 'Europa', v]))}</div>
        <div class="card"><h2>Prendas más vistas</h2>${bars(d.prod_views)}</div>
        <div class="card"><h2>Prendas más agregadas al carrito</h2>${bars(d.prod_adds)}</div>
      </div>
      <div class="card"><h2>Edad y género</h2><p style="font-size:14px;line-height:1.6">La tienda no puede saber la edad de quien entra. Eso lo calculan Meta y Google con sus propios datos: ${d.pixel ? '✅ el píxel de Meta está conectado. Lo ves en <b>Meta Business Suite → Estadísticas → Público</b> y en el Administrador de anuncios.' : 'conectá el <b>píxel de Meta</b> en Configuración → General para verlo en Meta Business Suite.'} ${d.ga4 ? '✅ Google Analytics está conectado (Informes → Usuario → Datos demográficos).' : ''}</p></div>`;
  };
  view.innerHTML = `<div class="ph"><h1>Estadísticas</h1><div class="actions">${statTabs('tienda')}<div class="seg" id="stSeg">${[7, 30, 90].map(n => `<button data-d="${n}" class="${n === days ? 'on' : ''}">${n} días</button>`).join('')}</div></div></div><div id="stBody"><div class="empty">Cargando…</div></div>
    <p class="hint" style="margin-top:12px">Datos anónimos: no se guardan nombres, emails ni IP. Para saber qué publicación de Instagram trae más visitas, compartí los links con <b>?utm_source=instagram</b> al final (ej: juanalovemacrame.com/?utm_source=instagram).</p>`;
  view.querySelectorAll('#stSeg [data-d]').forEach(b => b.onclick = () => { days = Number(b.dataset.d); localStorage.setItem('jl_stdays', days); view.querySelectorAll('#stSeg button').forEach(x => x.classList.toggle('on', x === b)); load(); });
  await load();
}

const statTabs = on => `<div class="seg" style="margin:0 8px 0 0">${[['tienda', 'Tienda', '#/estadisticas'], ['canales', 'Meta vs Google', '#/estadisticas/canales'], ['google', 'Google', '#/estadisticas/google']].map(([k, l, h]) => `<a href="${h}" class="${k === on ? 'on' : ''}">${l}</a>`).join('')}</div>`;
// Estadísticas → Meta vs Google: los dos canales lado a lado, con los datos propios de la tienda
async function statsChannels() {
  let days = Number(localStorage.getItem('jl_stdays')) || 30;
  view.innerHTML = `<div class="ph"><h1>Estadísticas</h1><div class="actions">${statTabs('canales')}<div class="seg" id="stSeg">${[7, 30, 90].map(n => `<button data-d="${n}" class="${n === days ? 'on' : ''}">${n} días</button>`).join('')}</div></div></div><div id="chBody"><div class="card">Cargando…</div></div>`;
  const nf = new Intl.NumberFormat('es-AR');
  const money = rev => Object.entries(rev).map(([c, v]) => new Intl.NumberFormat(c === 'ARS' ? 'es-AR' : 'es-ES', { style: 'currency', currency: c, maximumFractionDigits: c === 'ARS' ? 0 : 2 }).format(v)).join(' + ') || '—';
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  const sum = (...xs) => { const o = { sessions: 0, add: 0, checkout: 0, orders: 0, paid: 0, revenue: {} }; xs.forEach(x => { for (const k of ['sessions', 'add', 'checkout', 'orders', 'paid']) o[k] += x[k]; for (const [c, v] of Object.entries(x.revenue)) o.revenue[c] = Math.round(((o.revenue[c] || 0) + v) * 100) / 100; }); return o; };
  const load = async () => {
    const [d, s] = await Promise.all([api('/api/admin/stats?days=' + days), api('/api/admin/settings')]);
    const c = d.channels, meta = sum(c.meta_ads, c.meta_org), google = sum(c.google_ads, c.google_org), total = d.totals.sessions;
    const col = (name, cls, x, ads, org, ok, okTxt) => `<div class="card ch-col ${cls}"><div class="ch-head"><b>${name}</b><span class="tag ${ok ? 'ok' : 'warn'}">${okTxt}</span></div>
      <div class="ch-big"><div><div class="l">Visitas</div><div class="v">${nf.format(x.sessions)}</div><div class="s">${pct(x.sessions, total)} del total</div></div>
        <div><div class="l">Ventas</div><div class="v">${nf.format(x.orders)}</div><div class="s">${nf.format(x.paid)} pagadas</div></div>
        <div><div class="l">Facturado</div><div class="v sm">${money(x.revenue)}</div><div class="s">solo pagadas</div></div></div>
      <div class="ch-fun">${[['Visitas', x.sessions], ['Agregaron al carrito', x.add], ['Empezaron el pago', x.checkout], ['Compraron', x.orders]].map(([l, v]) => `<div class="hb"><span class="hb-l">${l}</span><span class="hb-t"><i style="width:${x.sessions ? Math.max(2, v / x.sessions * 100) : 0}%"></i></span><span class="hb-v">${nf.format(v)}</span></div>`).join('')}</div>
      <div class="ch-kpis"><span>Conversión <b>${pct(x.orders, x.sessions)}</b></span><span>Carrito abandonado <b>${x.add ? Math.max(0, Math.round((1 - x.orders / x.add) * 100)) + '%' : '—'}</b></span></div>
      <table class="ch-split"><tr><th></th><th>Visitas</th><th>Carrito</th><th>Ventas</th><th>Facturado</th></tr>
        ${[['Anuncios', ads], ['Orgánico', org]].map(([l, y]) => `<tr><td>${l}</td><td>${nf.format(y.sessions)}</td><td>${nf.format(y.add)}</td><td>${nf.format(y.orders)}</td><td>${money(y.revenue)}</td></tr>`).join('')}</table></div>`;
    const mx = Math.max(1, ...d.ch_series.map(x => Math.max(x.meta, x.google)));
    const fmtD = x => new Date(x + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
    const win = (a, b) => a === b ? '=' : a > b ? 'Meta' : 'Google';
    view.querySelector('#chBody').innerHTML = `
      <div class="grid2c">${col('Meta <small>Instagram + Facebook</small>', 'meta', meta, c.meta_ads, c.meta_org, !!s.meta_pixel_id, s.meta_pixel_id ? 'Píxel conectado' : 'Sin píxel')}
        ${col('Google <small>Búsqueda + Ads</small>', 'google', google, c.google_ads, c.google_org, true, 'Tag Manager')}</div>
      <div class="card"><h2>Visitas por día <small><span class="ch-key meta"></span> Meta <span class="ch-key google"></span> Google</small></h2>
        <div class="vchart ch-chart">${d.ch_series.map(x => `<div class="vc" title="${fmtD(x.date)}: Meta ${x.meta} · Google ${x.google}"><i class="m" style="height:${x.meta / mx * 100}%"></i><i class="g" style="height:${x.google / mx * 100}%"></i></div>`).join('')}</div>
        <div class="vaxis"><span>${fmtD(d.ch_series[0].date)}</span><span>${fmtD(d.ch_series[d.ch_series.length - 1].date)}</span></div></div>
      <div class="card"><h2>Quién rinde más <small>últimos ${days} días</small></h2>
        <table class="ch-split ch-cmp"><tr><th></th><th>Meta</th><th>Google</th><th>Gana</th></tr>
          ${[['Visitas', meta.sessions, google.sessions], ['Agregaron al carrito', meta.add, google.add], ['Ventas', meta.orders, google.orders]].map(([l, a, b]) => `<tr><td>${l}</td><td>${nf.format(a)}</td><td>${nf.format(b)}</td><td><b>${win(a, b)}</b></td></tr>`).join('')}
          <tr><td>Conversión</td><td>${pct(meta.orders, meta.sessions)}</td><td>${pct(google.orders, google.sessions)}</td><td><b>${meta.sessions && google.sessions ? win(meta.orders / meta.sessions, google.orders / google.sessions) : '—'}</b></td></tr>
          <tr><td>Resto (directo, WhatsApp, TikTok…)</td><td colspan="3">${nf.format(c.otros.sessions)} visitas · ${nf.format(c.otros.orders)} ventas</td></tr></table>
        <p class="hint" style="margin-top:12px">Son datos de la propia tienda: cuentan a todas las personas, hayan aceptado las cookies o no. Meta y Google en sus paneles van a mostrar menos, porque solo ven a quien aceptó.</p></div>
      <div class="card"><h2>Para separar anuncios de orgánico</h2>
        <ol class="g-steps"><li><b>Anuncios de Meta:</b> en cada anuncio → <b>Parámetros de URL</b> → <code>utm_source=instagram&amp;utm_medium=paid</code> (o <code>facebook</code>).</li>
        <li><b>Google Ads:</b> se detecta solo (el clic trae <code>gclid</code>). Dejá activado el "etiquetado automático" en Google Ads.</li>
        <li><b>Publicaciones e historias:</b> el link de la bio o de una historia cuenta como <b>orgánico</b>. Si querés distinguir campañas, sumale <code>utm_campaign=nombre</code>.</li></ol>
        <p class="hint" style="margin-top:10px">Lo que esto no muestra es cuánto gastaste en anuncios (y cuánto vuelve por cada peso invertido). Eso se lee de las cuentas publicitarias de Meta y Google y requiere conectarlas aparte.</p></div>`;
  };
  view.querySelectorAll('#stSeg [data-d]').forEach(b => b.onclick = () => { days = Number(b.dataset.d); localStorage.setItem('jl_stdays', days); view.querySelectorAll('#stSeg button').forEach(x => x.classList.toggle('on', x === b)); load(); });
  await load();
}

// Estadísticas → Google: estado de Tag Manager, consentimiento y el informe de Looker Studio
async function statsGoogle() {
  view.innerHTML = `<div class="ph"><h1>Estadísticas</h1><div class="actions">${statTabs('google')}</div></div><div id="gBody"><div class="card">Cargando…</div></div>`;
  const [s, d, html] = await Promise.all([api('/api/admin/settings'), api('/api/admin/stats?days=30'), fetch(location.pathname.endsWith('admin.html') ? 'index.html' : '/', { cache: 'no-store' }).then(r => r.text()).catch(() => '')]);
  const gtm = (html.match(/GTM-[A-Z0-9]{4,12}/) || [''])[0];
  const t = d.totals, ans = t.consent_yes + t.consent_no, rate = ans ? Math.round(t.consent_yes / ans * 100) : null;
  const row = (ok, title, txt) => `<div class="g-row"><span class="g-dot ${ok === true ? 'ok' : ok === false ? 'bad' : 'warn'}"></span><div><b>${title}</b><div class="muted" style="font-size:13px">${txt}</div></div></div>`;
  view.querySelector('#gBody').innerHTML = `
    <div class="stats">
      <div class="stat"><div class="l">Google Tag Manager</div><div class="v" style="font-size:20px">${gtm ? esc(gtm) : 'No detectado'}</div><div class="s">${gtm ? 'instalado en todas las páginas' : 'falta subir la última versión'}</div></div>
      <div class="stat hl"><div class="l">Aceptaron cookies</div><div class="v">${rate == null ? '—' : rate + '%'}</div><div class="s">${ans ? `${t.consent_yes} de ${ans} respuestas (30 días)` : 'todavía sin respuestas'}</div></div>
      <div class="stat"><div class="l">Visitas que Google puede medir</div><div class="v">${rate == null ? '—' : '≈ ' + Math.round(t.sessions * rate / 100)}</div><div class="s">de ${t.sessions} visitas reales (menú Tienda)</div></div>
      <div class="stat"><div class="l">Google Analytics 4</div><div class="v" style="font-size:20px">${s.ga4_id ? esc(s.ga4_id) : 'Desde Tag Manager'}</div><div class="s">${s.ga4_id ? 'cargado directo en la tienda' : 'se configura dentro de GTM'}</div></div>
    </div>
    ${s.looker_url ? `<div class="card" style="padding:0;overflow:hidden"><iframe src="${esc(s.looker_url)}" class="looker" title="Informe de Google" allowfullscreen sandbox="allow-storage-access-by-user-activation allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe></div>
      <p class="hint" style="margin:-6px 0 16px">Si el informe no se ve, abrí <a href="${esc(s.looker_url.replace('/embed/', '/'))}" target="_blank" rel="noopener">el informe en Google</a> con la cuenta que lo creó, o revisá que esté compartido.</p>`
    : `<div class="card"><h2>Tu informe de Google, acá adentro</h2><p style="font-size:14px;line-height:1.7">Google no deja leer sus números desde otra web sin una conexión técnica aparte. La forma simple es un <b>informe de Looker Studio</b> (gratis) que se ve en esta pestaña:</p>
      <ol class="g-steps"><li>Entrá a <a href="https://lookerstudio.google.com" target="_blank" rel="noopener">lookerstudio.google.com</a> con la cuenta de Google de la tienda → <b>Crear → Informe</b> → conector <b>Google Analytics</b> → elegí la propiedad de la tienda.</li>
      <li>Usá una plantilla (por ejemplo, la de "GA4") o agregá gráficos: usuarios, país, fuente de tráfico, edad, género, dispositivo.</li>
      <li><b>Archivo → Insertar informe → Habilitar inserción</b>, y en <b>Compartir</b> dale acceso a tu cuenta de Google.</li>
      <li>Copiá el link y pegalo en <a href="#/config">Configuración → General → "Informe de Looker Studio"</a>.</li></ol></div>`}
    <div class="grid2c">
      <div class="card"><h2>Estado de la instalación</h2>
        ${row(!!gtm, 'Tag Manager en la tienda', gtm ? `El contenedor ${esc(gtm)} carga en el &lt;head&gt; de todas las páginas.` : 'No se encontró en la tienda publicada. Subí la última versión.')}
        ${row(true, 'Modo de consentimiento', 'Google arranca con todo "denegado" y se habilita solo si la persona acepta las cookies.')}
        ${row(true, 'Páginas vistas de la tienda', 'Cada cambio de página manda <b>page_view</b> a Google y el evento <b>jl_page_view</b> a Tag Manager (la tienda no recarga la página).')}
        ${row(true, 'Eventos de compra', 'view_item, add_to_cart, begin_checkout y purchase (con número de pedido y monto).')}
        ${row(s.ga4_id ? null : undefined, 'GA4', s.ga4_id ? 'Está cargado directo <b>y</b> puede estar en Tag Manager: si lo agregaste en GTM, borrá el ID en Configuración para no contar doble.' : 'Agregá la etiqueta de Google (GA4) dentro de Tag Manager.')}
      </div>
      <div class="card"><h2>Accesos directos</h2>
        <p class="g-links"><a class="btn ghost" target="_blank" rel="noopener" href="https://tagmanager.google.com/">Abrir Tag Manager</a><a class="btn ghost" target="_blank" rel="noopener" href="https://analytics.google.com/">Abrir Google Analytics</a>${s.looker_url ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(s.looker_url.replace('/embed/', '/'))}">Abrir informe</a>` : ''}</p>
        <h2 style="margin-top:18px">Para que GA4 mida bien (en Tag Manager)</h2>
        <ol class="g-steps"><li>Etiqueta nueva → <b>Etiqueta de Google</b> con tu ID G-… → activador <b>Initialization - All Pages</b>.</li>
        <li>En esa etiqueta, <b>Configuración</b> → parámetro <code>send_page_view</code> = <code>false</code>. La tienda ya manda las páginas vistas y las compras sola; así no se cuentan doble.</li>
        <li>No crees otra etiqueta de page_view.</li>
        <li><b>Vista previa</b> para probar y después <b>Enviar → Publicar</b>.</li></ol></div>
    </div>`;
}

async function customers() {
  setNav('clientes', 'Clientes');
  let list = await api('/api/admin/customers');
  view.innerHTML = `<div class="ph"><h1>Clientes</h1></div>
    <div class="card" style="margin-bottom:16px"><h2>Contactos para promos <small>Solo quienes aceptaron recibir novedades al comprar</small></h2>
      <div class="filters" style="padding:0;border:0;flex-wrap:wrap;gap:8px">
        <select id="creg"><option value="">Todas las regiones</option><option value="ar">Argentina</option><option value="eu">Europa</option></select>
        <label style="display:inline-flex;align-items:center;gap:8px;font-size:14px;cursor:pointer"><input type="checkbox" id="conly" checked style="width:auto"> Solo quienes aceptan promos</label>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button class="btn" id="cpEmails">Copiar emails</button><button class="btn" id="cpPhones">Copiar teléfonos</button><button class="btn ghost" id="cpCsv">Descargar Excel (CSV)</button>
      </div>
      <div class="hint" id="ccount" style="margin-top:8px"></div>
      <div class="hint">Pegá los emails en <b>CCO</b> (copia oculta), nunca en "Para", así nadie ve los mails de las demás. Incluí siempre "Si no querés recibir más mensajes, respondé BAJA".</div>
    </div>
    <div class="tablewrap"><div class="filters"><input id="q" placeholder="Buscar cliente"></div><div id="clist"></div></div>`;
  const sel = () => {
    const q = $('#q').value.toLowerCase(), r = $('#creg').value, only = $('#conly').checked;
    return list.filter(c => (!q || [c.name, c.email, c.phone].join(' ').toLowerCase().includes(q)) && (!r || c.region === r) && (!only || c.marketing));
  };
  const phone = (c) => { const d = String(c.phone || '').replace(/[^\d+]/g, ''); return d; };
  const copy = async (txt, msg) => { if (!txt) return toast('No hay contactos para copiar'); try { await navigator.clipboard.writeText(txt); toast(msg); } catch { prompt('Copiá esto:', txt); } };
  const draw = () => {
    const rows = sel(); const ok = rows.filter(c => c.marketing).length;
    $('#ccount').textContent = `${rows.length} cliente${rows.length === 1 ? '' : 's'} en la lista · ${ok} aceptan promos`;
    $('#clist').innerHTML = rows.length ? `<table><thead><tr><th>Nombre</th><th class="hide-m">Contacto</th><th class="hide-m">Ubicación</th><th>Compras</th><th>Total gastado</th><th>Promos</th></tr></thead><tbody>
      ${rows.map(c => `<tr class="click" data-mail="${esc(c.email)}"><td><b>${esc(c.name)}</b><div class="muted" style="font-size:12px">Última: ${fdate(c.last_order, c.region)}</div></td>
      <td class="hide-m">${esc(c.email)}<div class="muted" style="font-size:12px">${esc(c.phone)}</div></td><td class="hide-m">${esc([c.city, c.province].filter(Boolean).join(', ') || '—')}</td><td>${c.orders}</td><td class="num">${Object.entries(c.spent).map(([cur, v]) => money(v, cur)).join('<br>') || '—'}</td>
      <td>${c.marketing ? `<span class="tag ok">Sí</span> <button class="btn ghost sm" data-out="${esc(c.email)}">Dar de baja</button>` : c.opted_out ? `<span class="tag neutral">De baja</span> <button class="btn ghost sm" data-in="${esc(c.email)}">Reactivar</button>` : '<span class="tag neutral">No</span>'}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty"><b>${list.length ? 'Sin resultados' : 'Todavía no hay clientes'}</b>${list.length ? 'Probá sacar el filtro "Solo quienes aceptan promos".' : 'Se crean automáticamente con cada compra.'}</div>`;
    $('#clist').querySelectorAll('tr[data-mail]').forEach(tr => tr.onclick = (e) => { if (e.target.closest('button')) return; location.hash = '#/ventas?q=' + encodeURIComponent(tr.dataset.mail); });
    $('#clist').querySelectorAll('[data-out],[data-in]').forEach(bt => bt.onclick = async (e) => {
      e.stopPropagation(); const out = !!bt.dataset.out; const email = bt.dataset.out || bt.dataset.in;
      if (out && !confirm(`¿Dar de baja a ${email}? No va a aparecer más en los contactos para promos.`)) return;
      if (!out && !confirm('Reactivá solo si la clienta te pidió volver a recibir promos. ¿Confirmás?')) return;
      await api('/api/admin/customers/optout', { method: 'POST', body: { email, out } });
      list = await api('/api/admin/customers'); draw(); toast(out ? 'Dada de baja' : 'Reactivada');
    });
  };
  $('#cpEmails').onclick = () => { const r = sel().filter(c => c.marketing); copy(r.map(c => c.email).join(', '), `${r.length} emails copiados`); };
  $('#cpPhones').onclick = () => { const r = sel().filter(c => c.marketing && phone(c)); copy(r.map(phone).join('\n'), `${r.length} teléfonos copiados`); };
  $('#cpCsv').onclick = () => {
    const r = sel(); if (!r.length) return toast('No hay clientes en la lista');
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = '﻿' + ['Nombre;Email;Teléfono;Región;Ciudad;Provincia;Compras;Última compra;Acepta promos', ...r.map(c => [c.name, c.email, c.phone, c.region === 'ar' ? 'Argentina' : 'Europa', c.city, c.province, c.orders, String(c.last_order).slice(0, 10), c.marketing ? 'Sí' : 'No'].map(q).join(';'))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'clientes-juana-love.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#q').oninput = draw; $('#creg').onchange = draw; $('#conly').onchange = draw; draw();
}

// ---------- Configuración ----------
async function settings() {
  setNav('configuracion', 'Configuración');
  const s = await api('/api/admin/settings');
  const SW = (k, label, hint) => `<div class="check" style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px"><div><b>${label}</b><div class="muted" style="font-size:13px">${hint}</div></div><label class="switch"><input type="checkbox" data-sw="${k}" ${s[k] === '1' ? 'checked' : ''}><span></span></label></div>`;
  const F = (k, label, hint = '', type = 'text') => `<div class="f"><label>${label}</label>${type === 'textarea' ? `<textarea name="${k}" style="min-height:90px">${esc(s[k])}</textarea>` : `<input name="${k}" type="${type}" ${type === 'number' ? 'step="any" min="0"' : ''} value="${esc(s[k])}">`}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const tabsHtml = `<div class="tabs" id="stabs" style="margin-bottom:16px;background:#fff;border:1px solid var(--line);border-radius:10px">
      <button type="button" data-t="general">General</button><button type="button" data-t="eu">Europa (€)</button><button type="button" data-t="ar">Argentina ($)</button></div>`;
  view.innerHTML = `<div class="ph"><h1>Configuración</h1></div>${tabsHtml}
    <form id="sf" class="form" style="grid-template-columns:1fr;max-width:820px">
      <div data-tab="general">
        <div class="card"><h2>Regiones <small>Al entrar, la clienta elige dónde compra</small></h2>
          ${SW('region_ar', 'Vender en Argentina', 'Precios en pesos, envíos a todo el país.')}
          ${SW('region_eu', 'Vender en Europa', 'Precios en euros, envíos en España.')}
          <div class="hint" style="margin-top:10px">Si dejás una sola región activa, la tienda no pregunta y entra directo. Para compartir el link de una región: agregá <b>?r=ar</b> o <b>?r=eu</b> al final del link.</div>
        </div>
        <div class="card"><h2>Mails automáticos</h2>
          <p>${s.mail_configured ? '✅ <b>Activados.</b> La clienta recibe un mail al comprar (con el detalle y cómo pagar), otro cuando marcás el pago (con los códigos de gift card) y otro cuando marcás el pedido como enviado. A vos te llega un aviso de cada venta nueva al email de "Textos y contacto".' : (s.demo ? 'En la demo no se envían mails.' : '⚠️ <b>Todavía no están conectados.</b> Hace falta cargar la clave de Resend en Netlify (variable RESEND_API_KEY). Los pasos están en el README.')}</p>
        </div>
        <div class="card"><h2>Píxel y estadísticas <small>Las estadísticas propias ya funcionan solas (menú Estadísticas)</small></h2>
          ${F('meta_pixel_id', 'ID del píxel de Meta (Instagram / Facebook)', 'Solo el número (ej: 123456789012345). Se saca en Meta Business Suite → Administrador de eventos → Conectar datos → Web. Sirve para medir anuncios y ver edad y género del público.')}
          ${F('ga4_id', 'ID de Google Analytics 4 (opcional)', 'Dejalo vacío si GA4 ya está dentro de Google Tag Manager (si no, se cuenta doble). Empieza con G-.')}
          ${F('looker_url', 'Informe de Looker Studio (opcional)', 'El link de tu informe de Google (lookerstudio.google.com/reporting/…). Se ve en Estadísticas → Google.')}
          <div class="hint">Si cargás alguno, la tienda muestra un aviso de cookies y solo los activa si la persona acepta (lo exige la ley en España y Argentina).</div>
        </div>
        <div class="card"><h2>Productos sin stock</h2>
          ${SW('mto_all', 'Se pueden encargar', 'Cuando un producto (o una talla/color) se queda sin stock, la clienta lo puede encargar y se teje a pedido.')}
          ${F('mto_days', 'Demora hasta tenerlo listo', 'Ej: 10 a 15 días. A la clienta le aparece "Demora aprox. 10 a 15 días en estar lista y después se envía". Cada producto puede tener su propia demora.')}
        </div>
        <div class="card"><h2>Gift cards</h2>
          ${SW('gift_on', 'Vender gift cards', 'Aparece "Gift Card" en el menú. Es digital: cuando marcás el pago, a la clienta le llega el código por mail.')}
          <div class="f-row">${REGIONS_ON.includes('eu') ? F('gift_amounts', 'Montos en Europa (€)', 'Separados por coma. Ej: 50, 100, 150') : ''}${REGIONS_ON.includes('ar') ? F('ar_gift_amounts', 'Montos en Argentina ($)', 'Separados por coma. Ej: 30000, 60000, 100000') : ''}</div>
          <div class="hint"><a href="#/giftcards" style="text-decoration:underline">Ver las gift cards vendidas y sus saldos</a></div>
        </div>
        <div class="card"><h2>Animación de entrada</h2>
          <div class="f"><select name="intro_style">${[['luz', 'Luz: la página aparece desde un destello blanco'], ['ninguna', 'Sin animación: entra directo a la foto'], ['palabras', 'Palabras: "Tejemos" + palabras que pasan sobre fondo chocolate'], ['arena', 'Arena: la arena cae al deslizar'], ['tejido', 'Tejido: una red de macramé que se desteje al deslizar']].map(([v, l]) => `<option value="${v}" ${s.intro_style === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <div class="hint">Se ve una vez por visita. Para volver a verla, abrí la tienda en una pestaña nueva.</div></div>
        </div>
        <div class="card"><h2>Banners del inicio <small>El primero es el que aparece debajo de la animación</small></h2>
          <div id="bannerList"></div>
          <button type="button" class="btn sm" id="addBanner">+ Agregar banner</button>
          <input type="file" id="bannerFile" accept="image/*" hidden>
          <div class="hint" style="margin-top:8px">Usá fotos horizontales. Los 3 textos aparecen sobre la foto (izquierda, centro, derecha).</div>
        </div>
        <div class="card"><h2>Copia de seguridad <small>Productos, ventas, clientes y configuración</small></h2>
          <p class="muted" style="font-size:13px;margin-bottom:12px">Los datos no se borran al actualizar la tienda. Igual conviene descargar una copia cada tanto (por ejemplo, una vez por mes) y guardarla en el celular o en Drive.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="bkDown">Descargar copia</button><button type="button" class="btn" id="bkUp">Restaurar una copia…</button></div>
          <input type="file" id="bkFile" accept="application/json,.json" hidden>
          <div class="hint" style="margin-top:8px">Las fotos quedan guardadas en la tienda; la copia guarda sus links.</div>
        </div>
        <div class="card"><h2>Textos y contacto</h2>
          ${F('about', 'Sobre nosotras', 'Para separar párrafos, dejá una línea en blanco.', 'textarea')}
          <div class="f"><label>Foto de "Nosotras"</label>
            <div style="display:flex;gap:12px;align-items:center"><img id="aboutPrev" src="${esc(s.about_image || '/img/logo.png')}" alt="" style="width:72px;height:96px;object-fit:cover;border-radius:8px;border:1px solid var(--line)">
            <button type="button" class="btn sm" id="aboutBtn">Cambiar foto</button></div>
            <input type="hidden" name="about_image" value="${esc(s.about_image || '')}"><input type="file" id="aboutFile" accept="image/*" hidden></div>
          <div class="f-row">${F('instagram', 'Instagram', 'Usuario, sin @')}${F('email', 'Email', '', 'email')}</div>
        </div>
      </div>

      <div data-tab="eu">
        <div class="card"><h2>Europa · Medios de pago</h2>
          ${SW('pay_paypal', 'PayPal', s.paypal_configured ? `Conectado (${s.paypal_env === 'live' ? 'cobros reales' : 'modo prueba'}). Los pagos se marcan como pagados solos.` : (s.demo ? 'En la demo el pago se simula.' : (s.paypal_me ? 'Con tu link de PayPal.me: la clienta paga con el monto ya cargado y vos marcás el pago a mano.' : 'Cargá abajo tu usuario de PayPal.me para usarlo ya, o conectá la cuenta en Netlify para que se confirme solo (ver guía). Sin ninguno de los dos, no aparece en la tienda.')))}
          ${SW('pay_bizum', 'Bizum', 'La clienta ve tu número y te envía el Bizum. Lo marcás como pagado a mano.')}
          ${F('bizum_phone', 'Teléfono de Bizum', 'Ej: 600 123 456')}
          ${s.paypal_configured ? '' : F('paypal_me', 'Usuario de PayPal.me', 'Sin conectar PayPal, la clienta paga con tu link paypal.me con el monto ya cargado y vos marcás el pago a mano. Ej: juanalovemacrame (sin la dirección). Se crea gratis en paypal.me.')}
          ${SW('pay_transfer', 'Transferencia bancaria', 'La clienta ve el IBAN. Lo marcás como pagado a mano.')}
          <div class="f-row">${F('transfer_iban', 'IBAN', 'Ej: ES00 0000 0000 0000 0000 0000')}${F('transfer_holder', 'Titular de la cuenta')}</div>
          ${F('transfer_discount', 'Descuento por transferencia (%)', 'Poné 0 para no aplicar descuento', 'number')}
          ${SW('pay_cash', 'Efectivo', 'Solo aparece si eligen recogida en persona.')}
        </div>
        <div class="card"><h2>Europa · Envíos <small>Dentro de España</small></h2>
          <div class="f-row">${F('shipping_cost', 'Coste de envío (€)', '', 'number')}${F('free_shipping_from', 'Envío gratis desde (€)', 'Poné 0 para desactivar', 'number')}</div>
          ${F('shipping_days', 'Plazo de entrega', 'Ej: 2 a 4 días laborables')}
          ${F('pickup_address', 'Info de recogida en persona', 'Ej: Recogida en Madrid centro, coordinamos por WhatsApp')}
        </div>
        <div class="card"><h2>Europa · Contacto y anuncio</h2>
          ${F('whatsapp', 'WhatsApp', 'Con código de país, sin + ni espacios. España: 34 + número. Ej: 34600123456')}
          ${F('announcement', 'Barra de anuncio (arriba de todo)')}
        </div>
        <div class="card"><h2>Europa · Datos legales <small>Obligatorios para vender online en España</small></h2>
          ${F('legal_holder', 'Nombre y apellidos del titular (o empresa)')}
          <div class="f-row">${F('legal_nif', 'NIF / NIE')}${F('legal_address', 'Domicilio')}</div>
          <div class="hint">Aparecen en el Aviso legal y en la Privacidad. Mientras estén vacíos, se ven como "pendiente de completar".</div>
        </div>
      </div>

      <div data-tab="ar">
        <div class="card"><h2>Argentina · Medios de pago</h2>
          ${SW('ar_pay_mp', 'Mercado Pago', s.mp_configured ? 'Conectado: la clienta paga en Mercado Pago (tarjeta, cuotas o dinero en cuenta) y la venta se marca como pagada sola.' : 'Sin conectar: la clienta paga con el link de abajo y lo marcás como pagado a mano. Para que se confirme solo, cargá el Access Token en Netlify (variable MP_ACCESS_TOKEN).')}
          ${s.mp_configured ? '' : F('ar_mp_link', 'Link de pago de Mercado Pago', 'Creá un link de pago en tu cuenta de Mercado Pago (monto abierto) y pegalo acá. Si lo dejás vacío, le mandás el link por WhatsApp.', 'url')}
          ${SW('ar_pay_transfer', 'Transferencia', 'La clienta ve el alias y el CBU. Lo marcás como pagado a mano.')}
          <div class="f-row">${F('ar_transfer_alias', 'Alias')}${F('ar_transfer_cbu', 'CBU / CVU')}</div>
          ${F('ar_transfer_holder', 'Titular de la cuenta')}
          ${F('ar_transfer_discount', 'Descuento por transferencia (%)', 'Poné 0 para no aplicar descuento', 'number')}
          ${SW('ar_pay_cash', 'Efectivo', 'Solo aparece si eligen retiro en persona.')}
        </div>
        <div class="card"><h2>Argentina · Envíos <small>A todo el país</small></h2>
          <div class="f-row">${F('ar_shipping_cost', 'Costo de envío ($)', '', 'number')}${F('ar_free_shipping_from', 'Envío gratis desde ($)', 'Poné 0 para desactivar', 'number')}</div>
          ${F('ar_shipping_days', 'Plazo de entrega', 'Ej: 3 a 7 días hábiles')}
          ${F('ar_pickup_address', 'Info de retiro en persona', 'Ej: Retiro en Palermo, coordinamos por WhatsApp')}
        </div>
        <div class="card"><h2>Argentina · Contacto y anuncio</h2>
          ${F('ar_whatsapp', 'WhatsApp', 'Con código de país, sin + ni espacios. Argentina: 549 + característica + número. Ej: 5491123456789')}
          ${F('ar_announcement', 'Barra de anuncio (arriba de todo)')}
        </div>
        <div class="card"><h2>Argentina · Datos del vendedor <small>Los pide la Ley de Defensa del Consumidor</small></h2>
          ${F('ar_legal_holder', 'Nombre y apellido (o razón social)')}
          <div class="f-row">${F('ar_legal_cuit', 'CUIT / CUIL')}${F('ar_legal_address', 'Domicilio')}</div>
          <div class="hint">Aparecen en Términos y Privacidad. La tienda ya muestra el Botón de arrepentimiento que exige la ley.</div>
        </div>
      </div>
      <div class="savebar" style="grid-column:1/-1"><button class="btn primary">Guardar cambios</button></div>
    </form>`;
  let tab = sessionStorage.getItem('jl_stab') || 'general';
  const showTab = t => { tab = t; sessionStorage.setItem('jl_stab', t); view.querySelectorAll('[data-tab]').forEach(d => d.style.display = d.dataset.tab === t ? '' : 'none'); view.querySelectorAll('#stabs [data-t]').forEach(b => b.classList.toggle('active', b.dataset.t === t)); };
  view.querySelectorAll('#stabs [data-t]').forEach(b => b.onclick = () => showTab(b.dataset.t));
  $('#bkDown').onclick = async () => {
    const data = await api('/api/admin/backup');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `juana-love-copia-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    toast('Copia descargada ✓');
  };
  $('#bkUp').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch { toast('Ese archivo no es una copia de la tienda'); return; }
    if (!await confirmBox('¿Restaurar esta copia?', 'Se reemplazan TODOS los productos, ventas y la configuración actuales por los de la copia. Conviene descargar una copia de lo actual antes.', 'Restaurar', true)) return;
    try { const r = await api('/api/admin/restore', { method: 'POST', body: data }); toast(`Copia restaurada: ${r.products} productos, ${r.orders} ventas ✓`); setTimeout(() => location.reload(), 1200); }
    catch (ex) { toast(ex.message); }
  };
  showTab(tab);
  let banners = [];
  try { banners = JSON.parse(s.banners || '[]'); } catch {}
  let target = null;
  const drawBanners = () => {
    $('#bannerList').innerHTML = banners.map((b, i) => `
      <div style="display:grid;grid-template-columns:120px 1fr;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)">
        <div><div class="photo" style="aspect-ratio:3/2;cursor:pointer" data-pick="${i}">${b.image ? `<img src="${esc(b.image)}" alt="">` : '<div class="drop" style="aspect-ratio:3/2;border:0">+ Foto</div>'}</div>
          <div style="display:flex;gap:4px;margin-top:6px"><button type="button" class="btn sm" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button type="button" class="btn sm" data-down="${i}" ${i < banners.length - 1 ? '' : 'disabled'} aria-label="Bajar">↓</button><button type="button" class="btn sm danger" data-del="${i}">Quitar</button></div></div>
        <div style="display:grid;gap:6px">${['l1', 'l2', 'l3'].map((k, j) => `<input data-b="${i}" data-k="${k}" value="${esc(b[k] || '')}" placeholder="${['Texto izquierda', 'Texto centro', 'Texto derecha'][j]}" style="padding:9px 12px;border:1px solid var(--line);border-radius:8px">`).join('')}</div>
      </div>`).join('') || '<p class="muted" style="margin-bottom:10px">Sin banners: se usa la primera foto de tus productos.</p>';
    $('#bannerList').querySelectorAll('[data-b]').forEach(inp => inp.oninput = () => banners[inp.dataset.b][inp.dataset.k] = inp.value);
    $('#bannerList').querySelectorAll('[data-pick]').forEach(el => el.onclick = () => { target = +el.dataset.pick; $('#bannerFile').click(); });
    $('#bannerList').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { banners.splice(+b.dataset.del, 1); drawBanners(); });
    $('#bannerList').querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [banners[i - 1], banners[i]] = [banners[i], banners[i - 1]]; drawBanners(); });
    $('#bannerList').querySelectorAll('[data-down]').forEach(b => b.onclick = () => { const i = +b.dataset.down; [banners[i + 1], banners[i]] = [banners[i], banners[i + 1]]; drawBanners(); });
  };
  $('#addBanner').onclick = () => { banners.push({ image: '', l1: '', l2: '', l3: '' }); target = banners.length - 1; drawBanners(); $('#bannerFile').click(); };
  $('#bannerFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || target == null) return;
    const fd = new FormData(); fd.append('images', await resizeImage(f, 2000));
    try { const r = await api('/api/admin/upload', { method: 'POST', body: fd }); if (r.urls[0]) banners[target].image = r.urls[0]; drawBanners(); toast('Foto cargada. Acordate de guardar.'); }
    catch (ex) { toast('No se pudo subir: ' + ex.message); }
  };
  drawBanners();
  $('#aboutBtn').onclick = () => $('#aboutFile').click();
  $('#aboutFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const fd = new FormData(); fd.append('images', await resizeImage(f, 2000));
    try { const r = await api('/api/admin/upload', { method: 'POST', body: fd }); if (r.urls[0]) { $('#sf').elements.about_image.value = r.urls[0]; $('#aboutPrev').src = r.urls[0]; toast('Foto cargada. Acordate de guardar.'); } }
    catch (ex) { toast('No se pudo subir: ' + ex.message); }
  };
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    body.banners = JSON.stringify(banners.filter(b => b.image));
    view.querySelectorAll('[data-sw]').forEach(i => body[i.dataset.sw] = i.checked ? '1' : '0');
    if (body.region_ar === '0' && body.region_eu === '0') { toast('Dejá al menos una región activa'); return; }
    const saved = await api('/api/admin/settings', { method: 'PUT', body });
    REGIONS_ON = ['eu', 'ar'].filter(r => saved['region_' + r] !== '0');
    toast('Configuración guardada ✓');
  };
}

// ---------- Router ----------
async function route() {
  const h = (location.hash || '#/').slice(1).split('?')[0];
  const [a, b] = h.split('/').filter(Boolean);
  window.scrollTo(0, 0);
  try {
    if (!a) await dashboard();
    else if (a === 'productos' && b) await productForm(b);
    else if (a === 'productos') await products();
    else if (a === 'inventario') await inventory();
    else if (a === 'categorias') await categories();
    else if (a === 'ventas' && b) await orderDetail(b);
    else if (a === 'ventas') { await orders(); const q = new URLSearchParams(location.hash.split('?')[1] || '').get('q'); if (q) { $('#q').value = q; $('#q').oninput(); } }
    else if (a === 'clientes') await customers();
    else if (a === 'talles' && b) await sizechartForm(b);
    else if (a === 'talles') await sizecharts();
    else if (a === 'estadisticas') await stats(b);
    else if (a === 'giftcards') await giftcards();
    else if (a === 'promos' && b) await promoForm(b);
    else if (a === 'promos') await promos();
    else if (a === 'configuracion') await settings();
    else await dashboard();
  } catch (ex) { if (ex.message !== 'Sesión vencida') view.innerHTML = `<div class="empty"><b>Ups</b>${esc(ex.message)}</div>`; }
}
window.addEventListener('hashchange', route);

async function start() {
  $('#shell').classList.remove('hidden');
  try { const me = await api('/api/admin/me'); if (me.regions && me.regions.length) REGIONS_ON = me.regions; if (REGIONS_ON.length === 1 && REGIONS_ON[0] === 'ar') TZ = 'America/Argentina/Buenos_Aires'; } catch {}
  refreshBadge(); route();
}
fetch('/api/admin/me').then(r => r.ok ? start() : showLogin()).catch(showLogin);
