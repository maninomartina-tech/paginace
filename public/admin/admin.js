// Panel de administración Juana Love
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let MONEY = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const money = n => { const v = Math.round((Number(n) || 0) * 100) / 100; return MONEY.format(v).replace(/[.,]00(?=\D*$)/, ''); };
let CUR_SYMBOL = '€';
function setCurrency(cur, loc) {
  try { MONEY = new Intl.NumberFormat(loc || 'es-ES', { style: 'currency', currency: cur || 'EUR' }); CUR_SYMBOL = (MONEY.formatToParts(0).find(p => p.type === 'currency') || {}).value || cur; } catch {}
}
let TZ = 'Europe/Madrid';
const fdate = s => { if (!s) return ''; const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z'); if (isNaN(d)) return ''; return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', timeZone: TZ }) + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: TZ }); };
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
const PM = { paypal: 'PayPal', bizum: 'Bizum', transferencia: 'Transferencia', efectivo: 'Efectivo' };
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
  const d = await api('/api/admin/dashboard');
  const days = d.last7.map(r => r.d);
  const vals = d.last7.map(r => r.v);
  const max = Math.max(...vals, 1);
  view.innerHTML = `
    <div class="ph"><h1>¡Hola! 👋</h1><div class="actions"><a class="btn primary" href="#/productos/nuevo">+ Agregar producto</a></div></div>
    <div class="stats">
      <div class="stat"><div class="l">Ventas de hoy</div><div class="v">${money(d.sales_today.v)}</div><div class="s">${d.sales_today.c} ventas pagadas</div></div>
      <div class="stat"><div class="l">Ventas del mes</div><div class="v">${money(d.sales_month.v)}</div><div class="s">${d.sales_month.c} ventas pagadas</div></div>
      <a class="stat ${d.pending_payment ? 'hl' : ''}" href="#/ventas?f=pendiente"><div class="l">Pagos por confirmar</div><div class="v">${d.pending_payment}</div><div class="s">Ver ventas →</div></a>
      <a class="stat ${d.to_ship ? 'hl' : ''}" href="#/ventas?f=enviar"><div class="l">Por enviar</div><div class="v">${d.to_ship}</div><div class="s">Ventas pagadas sin despachar →</div></a>
    </div>
    <div class="two">
      <div>
        <div class="card"><h2>Facturación últimos 7 días <small>solo ventas pagadas</small></h2>
          <div class="chart">${vals.map((v, i) => `<div class="col"><span class="val">${v ? money(v) : ''}</span><div class="bar" style="height:${(v / max) * 100}%"></div><span class="d">${new Date(days[i] + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short' })}</span></div>`).join('')}</div>
        </div>
        <div class="card" style="padding:0"><h2 style="padding:18px 20px 0">Últimas ventas <a href="#/ventas" class="btn sm">Ver todas</a></h2>
          ${d.recent.length ? `<table><tbody>${d.recent.map(o => `<tr class="click" onclick="location.hash='#/ventas/${o.id}'"><td><b>#${o.number}</b></td><td>${esc(o.customer_name)}</td><td class="num">${money(o.total)}</td><td class="hide-m">${o.status === 'cancelada' ? tag(['Cancelada', 'bad']) : tag(PAY[o.payment_status])}</td></tr>`).join('')}</tbody></table>`
            : '<div class="empty"><b>Todavía no hay ventas</b>Cuando alguien compre, la vas a ver acá.</div>'}
        </div>
      </div>
      <div>
        <div class="card"><h2>Stock bajo</h2>
          ${d.low_stock.length ? d.low_stock.map(p => `<a href="#/productos/${p.id}" class="pname" style="margin-bottom:10px"><img class="thumb" src="${esc(p.image || '/img/logo.png')}" alt="">
            <div>${esc(p.name)}<div class="muted" style="font-size:12px">${p.stock === 0 ? 'Sin stock' : `Quedan ${p.stock}`}</div></div></a>`).join('') : '<p class="muted">Todo en orden 👌</p>'}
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
      && (!fs || (fs === 'visible' && p.visible) || (fs === 'oculto' && !p.visible) || (fs === 'sinstock' && p.total_stock === 0)));
    $('#plist').innerHTML = !list.length ? '<div class="empty"><b>Cargá tu primer producto</b>Sumá fotos, precio y talles en un minuto.<br><br><a class="btn primary" href="#/productos/nuevo">+ Agregar producto</a></div>'
      : !rows.length ? '<div class="empty">No hay productos con esos filtros.</div>'
      : `<table><thead><tr><th>Producto</th><th>Stock</th><th>Precio</th><th class="hide-m">Promocional</th><th class="hide-m">Categoría</th><th>Visible</th><th></th></tr></thead><tbody>
      ${rows.map(p => `<tr class="click" data-id="${p.id}">
        <td><div class="pname"><img class="thumb" src="${esc(p.images[0] || '/img/logo.png')}" alt=""><div>${esc(p.name)}${p.featured ? ' <span class="tag neutral">Destacado</span>' : ''}${p.sku ? `<div class="muted" style="font-size:12px">${esc(p.sku)}</div>` : ''}</div></div></td>
        <td class="num">${p.total_stock == null ? '<span class="muted">Infinito</span>' : p.total_stock === 0 ? '<span class="tag bad">Sin stock</span>' : p.total_stock}</td>
        <td class="num">${money(p.price)}</td>
        <td class="num hide-m">${p.compare_price ? money(p.compare_price) : '<span class="muted">—</span>'}</td>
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
    $('#plist').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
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
  const [p, cats] = await Promise.all([isNew ? Promise.resolve(null) : api('/api/admin/products/' + id), api('/api/admin/categories')]);
  const st = p ? JSON.parse(JSON.stringify(p)) : { name: '', description: '', price: '', compare_price: '', category_id: '', images: [], variants: [], stock: '', sku: '', visible: true, featured: false };
  let useVariants = st.variants.length > 0;
  if (!useVariants && st.stock == null && !isNew) st.stock = '';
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
        <div class="card"><h2>Precios</h2>
          <div class="f-row">
            <div class="f"><label>Precio *</label><div class="prefix"><span>${CUR_SYMBOL}</span><input name="price" type="number" min="0" step="0.01" value="${esc(st.price)}" placeholder="0"></div></div>
            <div class="f"><label>Precio anterior (tachado)</label><div class="prefix"><span>${CUR_SYMBOL}</span><input name="compare_price" type="number" min="0" step="0.01" value="${esc(st.compare_price ?? '')}" placeholder="Opcional"></div><div class="hint">Si lo completás, el producto aparece en "Sale".</div></div>
          </div>
        </div>
        <div class="card"><h2>Talles y stock</h2>
          <div class="check"><div><b>¿Tiene talles o variantes?</b><div class="muted" style="font-size:13px">Ej: S, M, L o Único</div></div><label class="switch"><input type="checkbox" id="useVar" ${useVariants ? 'checked' : ''}><span></span></label></div>
          <div id="stockBox"></div>
          <div class="f" style="margin-top:12px"><label>SKU (código interno)</label><input name="sku" value="${esc(st.sku)}" placeholder="Opcional"></div>
        </div>
      </div>
      <div>
        <div class="card"><h2>Mostrar en la tienda</h2>
          <div class="check"><span>Visible</span><label class="switch"><input type="checkbox" name="visible" ${st.visible ? 'checked' : ''}><span></span></label></div>
          <div class="check"><span>Destacado en el inicio</span><label class="switch"><input type="checkbox" name="featured" ${st.featured ? 'checked' : ''}><span></span></label></div>
        </div>
        <div class="card"><h2>Categoría</h2>
          <div class="f"><select name="category_id"><option value="">Sin categoría</option>${cats.map(c => `<option value="${c.id}" ${c.id == st.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          <div class="hint"><a href="#/categorias" style="text-decoration:underline">Administrar categorías</a></div></div>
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
    drawPhotos();
  }
  $('#file').onchange = e => { if (e.target.files.length) uploadFiles(e.target.files); e.target.value = ''; };
  drawPhotos();

  // Stock / variantes
  const drawStock = () => {
    if (!useVariants) {
      $('#stockBox').innerHTML = `<div class="f" style="margin-top:12px"><label>Stock</label><input type="number" min="0" id="stockInput" value="${esc(st.stock ?? '')}" placeholder="Dejalo vacío si es infinito / a pedido"></div>`;
      $('#stockInput').oninput = e => st.stock = e.target.value;
      return;
    }
    if (!st.variants.length) st.variants = [{ name: 'S', stock: '' }, { name: 'M', stock: '' }, { name: 'L', stock: '' }];
    $('#stockBox').innerHTML = `<div class="variants" style="margin-top:12px">
      <div class="vrow muted" style="font-size:12px"><span>Talle</span><span>Stock</span><span></span></div>
      ${st.variants.map((v, i) => `<div class="vrow"><input data-vn="${i}" value="${esc(v.name)}" placeholder="Ej: M"><input data-vs="${i}" type="number" min="0" value="${esc(v.stock ?? '')}" placeholder="∞"><button type="button" class="btn sm danger" data-vr="${i}" aria-label="Quitar">×</button></div>`).join('')}
      <button type="button" class="btn sm" id="addVar">+ Agregar talle</button>
      <div class="hint" style="margin-top:8px">Stock vacío = sin límite.</div></div>`;
    $('#stockBox').querySelectorAll('[data-vn]').forEach(i => i.oninput = () => st.variants[i.dataset.vn].name = i.value);
    $('#stockBox').querySelectorAll('[data-vs]').forEach(i => i.oninput = () => st.variants[i.dataset.vs].stock = i.value);
    $('#stockBox').querySelectorAll('[data-vr]').forEach(b => b.onclick = () => { st.variants.splice(+b.dataset.vr, 1); if (!st.variants.length) { useVariants = false; $('#useVar').checked = false; } drawStock(); });
    $('#addVar').onclick = () => { st.variants.push({ name: '', stock: '' }); drawStock(); $('#stockBox').querySelector(`[data-vn="${st.variants.length - 1}"]`).focus(); };
  };
  $('#useVar').onchange = e => { useVariants = e.target.checked; drawStock(); };
  drawStock();

  $('#pf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    if (!f.name.value.trim()) { toast('Poné un nombre al producto'); f.name.focus(); return; }
    if (f.price.value === '') { toast('Poné el precio'); f.price.focus(); return; }
    if (f.compare_price.value && Number(f.compare_price.value) <= Number(f.price.value)) { toast('El precio anterior tiene que ser mayor al precio'); return; }
    const body = {
      name: f.name.value, description: f.description.value, price: f.price.value, compare_price: f.compare_price.value,
      category_id: f.category_id.value, sku: f.sku.value, visible: f.visible.checked, featured: f.featured.checked,
      images: st.images, variants: useVariants ? st.variants : [], stock: useVariants ? null : st.stock,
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
  view.innerHTML = `<div class="ph"><h1>Inventario</h1><button class="btn primary" id="saveInv">Guardar stock</button></div>
    <div class="tablewrap"><table><thead><tr><th>Producto</th><th>Talle</th><th>Stock</th></tr></thead><tbody>
    ${list.map(p => (p.variants.length ? p.variants : [{ name: '—', stock: p.stock, _single: true }]).map((v, i) => `<tr>
      <td>${i === 0 ? `<div class="pname"><img class="thumb" src="${esc(p.images[0] || '/img/logo.png')}" alt="">${esc(p.name)}</div>` : ''}</td>
      <td>${esc(v.name)}</td>
      <td><input type="number" min="0" style="width:100px;padding:8px;border:1px solid var(--line);border-radius:8px" data-p="${p.id}" data-v="${v._single ? '' : esc(v.name)}" value="${v.stock ?? ''}" placeholder="∞"></td></tr>`).join('')).join('')}
    </tbody></table>${list.length ? '' : '<div class="empty">No hay productos.</div>'}</div>`;
  $('#saveInv').onclick = async () => {
    const changed = new Set();
    view.querySelectorAll('input[data-p]').forEach(i => {
      const p = list.find(x => x.id == i.dataset.p);
      const val = i.value === '' ? null : Number(i.value);
      if (i.dataset.v) { const v = p.variants.find(x => x.name === i.dataset.v); if (v.stock !== val) { v.stock = val; changed.add(p); } }
      else if (p.stock !== val) { p.stock = val; changed.add(p); }
    });
    for (const p of changed) await api('/api/admin/products/' + p.id, { method: 'PUT', body: { ...p, slug: p.slug } });
    toast(changed.size ? `Stock actualizado (${changed.size} productos) ✓` : 'No hubo cambios');
  };
}

// ---------- Categorías ----------
async function categories() {
  setNav('categorias', '<a href="#/productos">Productos</a> / Categorías');
  const cats = await api('/api/admin/categories');
  view.innerHTML = `<div class="ph"><h1>Categorías</h1></div>
    <div class="card"><form id="cf" style="display:flex;gap:8px"><input id="cn" placeholder="Nueva categoría (ej: Polleras)" style="flex:1;padding:10px 12px;border:1px solid var(--line);border-radius:8px"><button class="btn primary">Agregar</button></form></div>
    <div class="tablewrap"><table><thead><tr><th>Nombre</th><th>Productos</th><th></th></tr></thead><tbody>
    ${cats.map(c => `<tr><td><input value="${esc(c.name)}" data-id="${c.id}" style="padding:8px 10px;border:1px solid transparent;border-radius:8px;width:100%;max-width:320px" onfocus="this.style.borderColor='var(--line)'" onblur="this.style.borderColor='transparent'"></td><td>${c.count}</td>
      <td style="text-align:right"><button class="btn sm danger" data-del="${c.id}">Borrar</button></td></tr>`).join('')}
    </tbody></table>${cats.length ? '' : '<div class="empty">Todavía no hay categorías.</div>'}</div>`;
  $('#cf').onsubmit = async e => { e.preventDefault(); if (!$('#cn').value.trim()) return; await api('/api/admin/categories', { method: 'POST', body: { name: $('#cn').value } }); toast('Categoría creada'); categories(); };
  view.querySelectorAll('input[data-id]').forEach(i => i.onchange = async () => { await api('/api/admin/categories/' + i.dataset.id, { method: 'PUT', body: { name: i.value } }); toast('Nombre actualizado'); });
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!await confirmBox('¿Borrar categoría?', 'Los productos de esta categoría quedan sin categoría (no se borran).', 'Borrar', true)) return;
    await api('/api/admin/categories/' + b.dataset.del, { method: 'DELETE' }); categories();
  });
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
        <td><b>#${o.number}</b></td><td class="num muted">${fdate(o.created_at)}</td><td>${esc(o.customer_name)}</td><td class="num">${money(o.total)}</td>
        <td class="hide-m">${o.items.reduce((a, i) => a + i.qty, 0)} u.</td>
        <td>${o.status === 'cancelada' ? tag(['Cancelada', 'bad']) : tag(PAY[o.payment_status])}</td>
        <td class="hide-m">${o.shipping_method === 'recogida' ? tag(o.shipping_status === 'entregado' ? ['Recogido', 'ok'] : ['Recogida', 'neutral']) : tag(SHIP[o.shipping_status] || ['—', 'neutral'])}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty"><b>${list.length ? 'No hay ventas en esta vista' : 'Todavía no hay ventas'}</b>${list.length ? '' : 'Compartí tu tienda para recibir las primeras 🙌'}</div>`;
  };
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; draw(); });
  $('#q').oninput = draw;
  $('#csv').onclick = () => {
    const head = ['Número', 'Fecha', 'Cliente', 'Email', 'Teléfono', 'DNI', 'Entrega', 'Dirección', 'Ciudad', 'Provincia', 'CP', 'Pago', 'Estado pago', 'Estado envío', 'Estado', 'Productos', 'Envío', 'Total'];
    const rows = list.map(o => [o.number, o.created_at, o.customer_name, o.customer_email, o.customer_phone, o.customer_dni, o.shipping_method, o.address, o.city, o.province, o.zip, PM[o.payment_method], o.payment_status, o.shipping_status, o.status,
      o.items.map(i => `${i.qty}x ${i.name}${i.variant ? ' (' + i.variant + ')' : ''}`).join(' | '), o.shipping_cost, o.total]);
    const csv = [head, ...rows].map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'ventas-juana-love.csv'; a.click();
  };
  draw();
}

async function orderDetail(id) {
  const o = await api('/api/admin/orders/' + id);
  setNav('ventas', `<a href="#/ventas">Ventas</a> / #${o.number}`);
  const phone = String(o.customer_phone || '').replace(/\D/g, '');
  // España: 9 cifras empezando por 6/7/9 → +34. Si ya trae prefijo internacional (00 o +), se respeta.
  const waNum = /^00/.test(phone) ? phone.slice(2) : (phone.length === 9 && /^[679]/.test(phone) ? '34' + phone : phone);
  const wa = msg => `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`;
  const first = (o.customer_name || '').split(' ')[0];
  const cancelled = o.status === 'cancelada';
  view.innerHTML = `
    <div class="ph"><h1>Venta #${o.number} ${cancelled ? tag(['Cancelada', 'bad']) : ''}</h1>
      <div class="actions">${!cancelled ? `<button class="btn" data-set='{"status":"${o.status === 'archivada' ? 'abierta' : 'archivada'}"}'>${o.status === 'archivada' ? 'Desarchivar' : 'Archivar'}</button><button class="btn danger" id="cancel">Cancelar venta</button>` : ''}</div></div>
    <p class="muted" style="margin:-12px 0 18px">${fdate(o.created_at)}</p>
    <div class="two">
      <div>
        <div class="card order-items"><h2>Productos</h2>
          ${o.items.map(i => `<div class="it"><img class="thumb" src="${esc(i.image || '/img/logo.png')}" alt=""><div>${esc(i.name)}${i.variant ? `<div class="muted" style="font-size:13px">Talle: ${esc(i.variant)}</div>` : ''}<div class="muted" style="font-size:13px">${i.qty} × ${money(i.price)}</div></div><span class="num">${money(i.qty * i.price)}</span></div>`).join('')}
          <div style="margin-top:12px">
            <div class="kv"><span class="muted">Subtotal</span><span class="num">${money(o.subtotal)}</span></div>
            ${o.discount ? `<div class="kv"><span class="muted">Descuento transferencia</span><span class="num">−${money(o.discount)}</span></div>` : ''}
            <div class="kv"><span class="muted">Envío</span><span class="num">${o.shipping_cost ? money(o.shipping_cost) : 'Gratis'}</span></div>
            <div class="kv total"><span>Total</span><span class="num">${money(o.total)}</span></div>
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
        <div class="card"><h2>${o.shipping_method === 'recogida' ? 'Recogida en persona' : 'Envío'} ${tag(SHIP[o.shipping_status] || ['—', 'neutral'])}</h2>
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
            ${o.payment_status === 'pagado' ? `<a class="btn" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Recibimos tu pago de la compra #${o.number}. ¡Gracias! Ya estamos preparando tu pedido 🧶`)}">Avisar pago recibido</a>` : `<a class="btn" target="_blank" rel="noopener" href="${wa(`Hola ${first}! Te recuerdo que tu compra #${o.number} por ${money(o.total)} está pendiente de pago. Cualquier duda escribime 💛`)}">Recordar pago</a>`}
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
async function customers() {
  setNav('clientes', 'Clientes');
  const list = await api('/api/admin/customers');
  view.innerHTML = `<div class="ph"><h1>Clientes</h1></div><div class="tablewrap">
    <div class="filters"><input id="q" placeholder="Buscar cliente"></div><div id="clist"></div></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const rows = list.filter(c => !q || [c.name, c.email, c.phone].join(' ').toLowerCase().includes(q));
    $('#clist').innerHTML = rows.length ? `<table><thead><tr><th>Nombre</th><th class="hide-m">Contacto</th><th class="hide-m">Ubicación</th><th>Compras</th><th>Total gastado</th></tr></thead><tbody>
      ${rows.map(c => `<tr class="click" onclick="location.hash='#/ventas?q=${encodeURIComponent(c.email)}'"><td><b>${esc(c.name)}</b><div class="muted" style="font-size:12px">Última: ${fdate(c.last_order)}</div></td>
      <td class="hide-m">${esc(c.email)}<div class="muted" style="font-size:12px">${esc(c.phone)}</div></td><td class="hide-m">${esc([c.city, c.province].filter(Boolean).join(', ') || '—')}</td><td>${c.orders}</td><td class="num">${money(c.spent)}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty"><b>${list.length ? 'Sin resultados' : 'Todavía no hay clientes'}</b>${list.length ? '' : 'Se crean automáticamente con cada compra.'}</div>`;
  };
  $('#q').oninput = draw; draw();
}

// ---------- Configuración ----------
async function settings() {
  setNav('configuracion', 'Configuración');
  const s = await api('/api/admin/settings');
  const SW = (k, label, hint) => `<div class="check" style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px"><div><b>${label}</b><div class="muted" style="font-size:13px">${hint}</div></div><label class="switch"><input type="checkbox" data-sw="${k}" ${s[k] === '1' ? 'checked' : ''}><span></span></label></div>`;
  const F = (k, label, hint = '', type = 'text') => `<div class="f"><label>${label}</label>${type === 'textarea' ? `<textarea name="${k}" style="min-height:90px">${esc(s[k])}</textarea>` : `<input name="${k}" type="${type}" ${type === 'number' ? 'step="any" min="0"' : ''} value="${esc(s[k])}">`}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  view.innerHTML = `<div class="ph"><h1>Configuración</h1></div>
    <form id="sf" class="form">
      <div>
        <div class="card"><h2>Medios de pago</h2>
          ${SW('pay_paypal', 'PayPal', s.paypal_configured ? `Conectado (${s.paypal_env === 'live' ? 'cobros reales' : 'modo prueba'}). Los pagos se marcan como pagados solos.` : (s.demo ? 'En la demo el pago se simula.' : 'Falta conectar la cuenta de PayPal en Netlify (ver guía). Mientras tanto no aparece en la tienda.'))}
          ${SW('pay_bizum', 'Bizum', 'La clienta ve tu número y te envía el Bizum. Lo marcás como pagado a mano.')}
          <div class="f" style="margin-left:0">${F('bizum_phone', 'Teléfono de Bizum', 'Ej: 600 123 456')}</div>
          ${SW('pay_transfer', 'Transferencia bancaria', 'La clienta ve el IBAN. Lo marcás como pagado a mano.')}
          <div class="f-row">${F('transfer_iban', 'IBAN', 'Ej: ES00 0000 0000 0000 0000 0000')}${F('transfer_holder', 'Titular de la cuenta')}</div>
          ${F('transfer_discount', 'Descuento por transferencia (%)', 'Poné 0 para no aplicar descuento', 'number')}
          ${SW('pay_cash', 'Efectivo', 'Solo aparece si eligen recogida en persona.')}
        </div>
        <div class="card"><h2>Envíos <small>Dentro de España</small></h2>
          <div class="f-row">${F('shipping_cost', `Coste de envío (${CUR_SYMBOL})`, '', 'number')}${F('free_shipping_from', `Envío gratis desde (${CUR_SYMBOL})`, 'Poné 0 para desactivar', 'number')}</div>
          ${F('shipping_days', 'Plazo de entrega', 'Ej: 2 a 4 días laborables')}
          ${F('pickup_address', 'Info de recogida en persona', 'Ej: Recogida en Madrid centro, coordinamos por WhatsApp')}
        </div>
        <div class="card"><h2>Datos legales <small>Obligatorios para vender online en España</small></h2>
          ${F('legal_holder', 'Nombre y apellidos del titular (o empresa)')}
          <div class="f-row">${F('legal_nif', 'NIF / NIE')}${F('legal_address', 'Domicilio')}</div>
          <div class="hint">Aparecen en el Aviso legal y en la Privacidad de la tienda. Mientras estén vacíos, se ven marcados como "pendiente de completar".</div>
        </div>
        <div class="card"><h2>Animación de entrada</h2>
          <div class="f"><select name="intro_style">${[['tejido', 'Tejido: una red de macramé que se desteje al deslizar'], ['arena', 'Arena: la arena cae al deslizar'], ['ninguna', 'Sin animación']].map(([v, l]) => `<option value="${v}" ${s.intro_style === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <div class="hint">Se ve una vez por visita. Para volver a verla, abrí la tienda en una pestaña nueva.</div></div>
        </div>
        <div class="card"><h2>Banners del inicio <small>El primero es el que aparece debajo de la animación</small></h2>
          <div id="bannerList"></div>
          <button type="button" class="btn sm" id="addBanner">+ Agregar banner</button>
          <input type="file" id="bannerFile" accept="image/*" hidden>
          <div class="hint" style="margin-top:8px">Usá fotos horizontales. Los 3 textos aparecen sobre la foto (izquierda, centro, derecha).</div>
        </div>
        <div class="card"><h2>Textos de la tienda</h2>
          ${F('announcement', 'Barra de anuncio (arriba de todo)')}
          ${F('hero_title', 'Frase del banner')}
          ${F('hero_subtitle', 'Texto de bienvenida')}
          ${F('about', 'Sobre nosotras', '', 'textarea')}
        </div>
      </div>
      <div>
        <div class="card"><h2>Contacto</h2>
          ${F('whatsapp', 'WhatsApp de la tienda', 'Con código de país, sin + ni espacios. España: 34 + número. Ej: 34600123456')}
          ${F('instagram', 'Instagram', 'Usuario, sin @')}
          ${F('email', 'Email', '', 'email')}
        </div>
        <div class="card"><h2>Moneda</h2>
          <div class="f"><select name="currency">${[['EUR', 'Euro (€)'], ['USD', 'Dólar (US$)'], ['ARS', 'Peso argentino ($)']].map(([v, l]) => `<option value="${v}" ${s.currency === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <div class="hint">Cambiar la moneda no convierte los precios: hay que revisarlos a mano.</div></div>
        </div>
      </div>
      <div class="savebar" style="grid-column:1/-1"><button class="btn primary">Guardar cambios</button></div>
    </form>`;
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
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    body.banners = JSON.stringify(banners.filter(b => b.image));
    view.querySelectorAll('[data-sw]').forEach(i => body[i.dataset.sw] = i.checked ? '1' : '0');
    const saved = await api('/api/admin/settings', { method: 'PUT', body }); setCurrency(saved.currency, saved.locale); toast('Configuración guardada ✓');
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
    else if (a === 'configuracion') await settings();
    else await dashboard();
  } catch (ex) { if (ex.message !== 'Sesión vencida') view.innerHTML = `<div class="empty"><b>Ups</b>${esc(ex.message)}</div>`; }
}
window.addEventListener('hashchange', route);

async function start() {
  $('#shell').classList.remove('hidden');
  try { const me = await api('/api/admin/me'); setCurrency(me.currency, me.locale); if (me.timezone) TZ = me.timezone; } catch {}
  refreshBadge(); route();
}
fetch('/api/admin/me').then(r => r.ok ? start() : showLogin()).catch(showLogin);
