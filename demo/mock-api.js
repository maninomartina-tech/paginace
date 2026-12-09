// DEMO: simula el servidor dentro del navegador (los datos quedan solo en este navegador).
(function () {
  const KEY = 'jl_demo_db_v1';
  const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
  const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'producto';
  const sizes = (a, b, c) => [{ name: 'S', stock: a }, { name: 'M', stock: b }, { name: 'L', stock: c }];
  function seed() {
    return {
      seq: { p: 3, c: 4, o: 0 },
      categories: [{ id: 1, name: 'Vestidos', slug: 'vestidos', position: 0 }, { id: 2, name: 'Tops', slug: 'tops', position: 1 }, { id: 3, name: 'Redes y salidas de playa', slug: 'redes', position: 2 }, { id: 4, name: 'Accesorios', slug: 'accesorios', position: 3 }],
      products: [
        { id: 1, name: 'Vestido Duna', slug: 'vestido-duna', description: 'Vestido largo de red anudada a mano en hilo de algodón color arena. Flecos largos que se mueven al caminar. Usalo sobre un conjunto negro o una bikini.\n\n• 100% algodón\n• Talle único ajustable\n• Lavar a mano en agua fría', price: 89000, compare_price: null, category_id: 1, images: ['img/seed-2.webp'], variants: [{ name: 'Único', stock: 4 }], stock: null, sku: 'JL-001', visible: true, featured: true, created_at: now() },
        { id: 2, name: 'Top Cacao con flecos', slug: 'top-cacao', description: 'Top de macramé color cacao con nudos en rombo y flecos asimétricos. Ideal sobre pantalón palazzo o pollera.\n\n• Hilo de algodón peinado\n• Tejido a mano\n• Lavar a mano', price: 64000, compare_price: 72000, category_id: 2, images: ['img/seed-1.webp'], variants: sizes(2, 3, 1), stock: null, sku: 'JL-002', visible: true, featured: true, created_at: now() },
        { id: 3, name: 'Red Médano', slug: 'red-medano', description: 'Pieza de red camel para usar sobre blazer, short o bikini. El básico más versátil de la colección.\n\n• 100% algodón\n• Talle único\n• Lavar a mano', price: 52000, compare_price: null, category_id: 3, images: ['img/seed-3.webp'], variants: [{ name: 'Único', stock: 6 }], stock: null, sku: 'JL-003', visible: true, featured: true, created_at: now() },
      ],
      orders: [],
      settings: {
        store_name: 'Juana Love Macramé', announcement: 'Envíos a todo el país · 3 cuotas sin interés', hero_title: 'Tejido a mano. Hecho para vos.',
        hero_subtitle: 'Prendas de macramé en colores tierra, anudadas una por una.', whatsapp: '5491100000000', instagram: 'juanalove.macrame', email: 'hola@juanalove.com',
        transfer_alias: 'JUANA.LOVE.MACRAME', transfer_cbu: '0000000000000000000000', transfer_holder: 'Juana Love', transfer_discount: '10', mp_link: '',
        shipping_cost: '6500', free_shipping_from: '120000', pickup_address: 'Retiro a coordinar por WhatsApp',
        intro_style: 'tejido',
  intro_line1: 'Juana Love®',
        intro_line2: 'Hecho a mano. Argentina.',
        intro_line3: 'Colección 2026',
        banners: JSON.stringify([
          { image: 'img/hero-1.webp', l1: 'Juana Love', l2: 'Macramé', l3: 'Colección 2026' },
          { image: 'img/hero-2.webp', l1: 'Hecho a mano', l2: 'Vestido Marea', l3: 'Verano' },
          { image: 'img/hero-3.webp', l1: 'Tejido nudo a nudo', l2: 'Línea Noche', l3: 'Nuevos ingresos' },
        ]),
        about: 'Juana Love nace del amor por lo hecho a mano. Cada pieza se anuda una por una con hilos de algodón, en una paleta inspirada en la tierra, la arena y el mar.',
      },
      session: false,
    };
  }
  let mem = null;
  const load = () => { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY)); } catch {} if (!mem) mem = seed(); else { mem.settings = { ...seed().settings, ...mem.settings }; mem.settings.banners = String(mem.settings.banners).replace(/"img\/seed-1\.webp","l1":"[^"]*","l2":"[^"]*"/, '"img/hero-3.webp","l1":"Tejido nudo a nudo","l2":"Línea Noche"'); } return mem; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {} };
  const clone = x => JSON.parse(JSON.stringify(x));
  const totalStock = p => p.variants.length ? p.variants.reduce((a, v) => a + (v.stock == null || v.stock === '' ? Infinity : Number(v.stock)), 0) : (p.stock == null ? Infinity : p.stock);
  const withCat = p => { const c = load().categories.find(c => c.id == p.category_id); return { ...clone(p), category_slug: c && c.slug, category_name: c && c.name }; };
  const uniq = (list, base, id) => { let s = slugify(base), i = 2; while (list.some(x => x.slug === s && x.id != id)) s = slugify(base) + '-' + i++; return s; };
  const num = v => (v === '' || v == null ? null : Number(v));
  const ar = () => new Date(Date.now() - 3 * 3600e3).toISOString();
  const arDate = s => new Date(new Date(s.replace(' ', 'T') + 'Z').getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  class E extends Error { constructor(m, s = 400) { super(m); this.status = s; } }

  function fields(b, id) {
    const db = load();
    return {
      name: String(b.name || '').trim() || 'Producto sin nombre', slug: uniq(db.products, b.slug || b.name, id), description: String(b.description || ''),
      price: Number(b.price) || 0, compare_price: num(b.compare_price), category_id: num(b.category_id), images: Array.isArray(b.images) ? b.images : [],
      variants: (b.variants || []).filter(v => String(v.name || '').trim()).map(v => ({ name: String(v.name).trim(), stock: num(v.stock) })),
      stock: num(b.stock), sku: String(b.sku || ''), visible: b.visible !== false, featured: !!b.featured,
    };
  }
  function restock(o) {
    for (const it of o.items) {
      const p = load().products.find(p => p.id === it.product_id); if (!p) continue;
      if (p.variants.length) { const v = p.variants.find(v => v.name === it.variant); if (v && v.stock != null) v.stock += it.qty; }
      else if (p.stock != null) p.stock += it.qty;
    }
  }

  async function handle(method, path, body) {
    const db = load();
    let m;
    // Públicas
    if (path === '/api/store') { const s = { ...db.settings }; delete s.transfer_cbu; return { settings: s, categories: clone(db.categories) }; }
    if (path === '/api/products') return db.products.filter(p => p.visible).sort((a, b) => b.featured - a.featured || b.id - a.id).map(withCat).map(p => ({ ...p, available: totalStock(p) > 0 }));
    if ((m = path.match(/^\/api\/products\/(.+)$/))) { const p = db.products.find(p => p.slug === decodeURIComponent(m[1]) && p.visible); if (!p) throw new E('Producto no encontrado', 404); return { ...withCat(p), available: totalStock(p) > 0 }; }
    if (path === '/api/orders' && method === 'POST') {
      const b = body, s = db.settings, snap = clone(db.products);
      try {
        const items = []; let subtotal = 0;
        for (const it of b.items || []) {
          const p = db.products.find(p => p.id === Number(it.product_id) && p.visible); const qty = Math.max(1, Math.min(20, parseInt(it.qty) || 1));
          if (!p) throw new E('Un producto del carrito ya no está disponible.');
          if (p.variants.length) { const v = p.variants.find(v => v.name === it.variant); if (!v) throw new E('Elegí un talle para ' + p.name); if (v.stock != null && v.stock < qty) throw new E(`No hay stock suficiente de ${p.name} (${v.name}).`); if (v.stock != null) v.stock -= qty; }
          else if (p.stock != null) { if (p.stock < qty) throw new E('No hay stock suficiente de ' + p.name); p.stock -= qty; }
          items.push({ product_id: p.id, name: p.name, variant: it.variant || '', price: p.price, qty, image: p.images[0] || '' }); subtotal += p.price * qty;
        }
        if (!items.length) throw new E('El carrito está vacío.');
        const shipping = b.shipping_method === 'envio' ? (subtotal >= Number(s.free_shipping_from || Infinity) ? 0 : Number(s.shipping_cost || 0)) : 0;
        const discount = b.payment_method === 'transferencia' ? Math.round(subtotal * Number(s.transfer_discount || 0) / 100) : 0;
        const total = subtotal - discount + shipping;
        const number = 1001 + db.orders.length;
        db.orders.push({ id: ++db.seq.o, number, customer_name: b.customer_name, customer_email: b.customer_email, customer_phone: b.customer_phone, customer_dni: b.customer_dni || '',
          shipping_method: b.shipping_method, shipping_cost: shipping, address: b.address || '', city: b.city || '', province: b.province || '', zip: b.zip || '', payment_method: b.payment_method,
          items, subtotal, total, notes: b.notes || '', payment_status: 'pendiente', shipping_status: 'sin_empaquetar', status: 'abierta', internal_notes: '', created_at: now() });
        save();
        return { number, total, subtotal, shipping, discount, items, payment: { method: b.payment_method, alias: s.transfer_alias, cbu: s.transfer_cbu, holder: s.transfer_holder, mp_link: s.mp_link }, whatsapp: s.whatsapp };
      } catch (e) { db.products = snap; throw e; }
    }
    // Admin
    if (path === '/api/admin/login') { if (body.password !== 'juana2026') throw new E('Contraseña incorrecta (demo: juana2026)', 401); db.session = true; save(); return { ok: true }; }
    if (path === '/api/admin/logout') { db.session = false; save(); return { ok: true }; }
    if (path.startsWith('/api/admin') && !db.session) throw new E('No autorizado', 401);
    if (path === '/api/admin/me') return { ok: true };
    if (path === '/api/admin/dashboard') {
      const paid = db.orders.filter(o => o.payment_status === 'pagado' && o.status !== 'cancelada');
      const today = ar().slice(0, 10), month = today.slice(0, 7), from = new Date(Date.now() - 3 * 3600e3 - 6 * 864e5).toISOString().slice(0, 10);
      const sum = l => ({ v: l.reduce((a, o) => a + o.total, 0), c: l.length });
      const by = {}; paid.filter(o => arDate(o.created_at) >= from).forEach(o => { const d = arDate(o.created_at); by[d] = by[d] || { d, v: 0, c: 0 }; by[d].v += o.total; by[d].c++; });
      return {
        sales_today: sum(paid.filter(o => arDate(o.created_at) === today)), sales_month: sum(paid.filter(o => arDate(o.created_at).startsWith(month))),
        pending_payment: db.orders.filter(o => o.payment_status === 'pendiente' && o.status !== 'cancelada').length,
        to_ship: paid.filter(o => !['enviado', 'entregado'].includes(o.shipping_status)).length, products: db.products.length, last7: Object.values(by),
        recent: clone(db.orders).reverse().slice(0, 6), low_stock: db.products.filter(p => totalStock(p) <= 2).map(p => ({ id: p.id, name: p.name, stock: totalStock(p), image: p.images[0] })),
      };
    }
    if (path === '/api/admin/products' && method === 'GET') return clone(db.products).reverse().map(withCat).map(p => ({ ...p, total_stock: totalStock(p) === Infinity ? null : totalStock(p) }));
    if (path === '/api/admin/products' && method === 'POST') { const p = { id: ++db.seq.p, ...fields(body), created_at: now() }; db.products.push(p); save(); return { id: p.id }; }
    if ((m = path.match(/^\/api\/admin\/products\/(\d+)$/))) {
      const i = db.products.findIndex(p => p.id == m[1]); if (i < 0) throw new E('No encontrado', 404);
      if (method === 'GET') return clone(db.products[i]);
      if (method === 'PUT') { Object.assign(db.products[i], fields(body, db.products[i].id)); save(); return { id: db.products[i].id }; }
      if (method === 'PATCH') { if ('visible' in body) db.products[i].visible = !!body.visible; if ('featured' in body) db.products[i].featured = !!body.featured; save(); return { ok: true }; }
      if (method === 'DELETE') { db.products.splice(i, 1); save(); return { ok: true }; }
    }
    if (path === '/api/admin/upload') {
      const urls = [];
      for (const f of body.getAll('images')) urls.push(await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }));
      return { urls };
    }
    if (path === '/api/admin/categories' && method === 'GET') return db.categories.map(c => ({ ...c, count: db.products.filter(p => p.category_id == c.id).length }));
    if (path === '/api/admin/categories' && method === 'POST') { db.categories.push({ id: ++db.seq.c, name: body.name.trim(), slug: uniq(db.categories, body.name), position: db.categories.length }); save(); return { ok: true }; }
    if ((m = path.match(/^\/api\/admin\/categories\/(\d+)$/))) {
      const c = db.categories.find(c => c.id == m[1]);
      if (method === 'PUT' && c) { c.name = body.name.trim(); c.slug = uniq(db.categories, c.name, c.id); }
      if (method === 'DELETE') { db.products.forEach(p => { if (p.category_id == m[1]) p.category_id = null; }); db.categories = db.categories.filter(c => c.id != m[1]); }
      save(); return { ok: true };
    }
    if (path === '/api/admin/orders') return clone(db.orders).reverse();
    if ((m = path.match(/^\/api\/admin\/orders\/(\d+)$/))) {
      const o = db.orders.find(o => o.id == m[1]); if (!o) throw new E('No encontrada', 404);
      if (method === 'PATCH') {
        if (body.status === 'cancelada' && o.status !== 'cancelada') restock(o);
        for (const k of ['payment_status', 'shipping_status', 'status', 'internal_notes']) if (k in body) o[k] = body[k];
        save();
      }
      return clone(o);
    }
    if (path === '/api/admin/customers') {
      const g = {};
      for (const o of db.orders) { const k = o.customer_email.toLowerCase(); const c = g[k] = g[k] || { email: o.customer_email, orders: 0, spent: 0, last_order: o.created_at };
        Object.assign(c, { name: o.customer_name, phone: o.customer_phone, city: o.city, province: o.province, last_order: o.created_at }); c.orders++; if (o.payment_status === 'pagado' && o.status !== 'cancelada') c.spent += o.total; }
      return Object.values(g).reverse();
    }
    if (path === '/api/admin/settings') { if (method === 'PUT') { Object.assign(db.settings, body); save(); } return clone(db.settings); }
    throw new E('No encontrado', 404);
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.startsWith('/api')) return realFetch(url, opts);
    const method = (opts.method || 'GET').toUpperCase();
    let body = opts.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch {} }
    const path = u.split('?')[0];
    try {
      const data = await handle(method, path, body || {});
      return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), { status: e.status || 500, headers: { 'Content-Type': 'application/json' } });
    }
  };
  window.resetDemo = () => { mem = seed(); save(); location.reload(); };
})();
