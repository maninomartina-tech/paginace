// Juana Love — lógica de la tienda (productos, ventas, panel, pagos).
// Funciona igual en Netlify (functions + blobs), en el servidor local (server.js) y en la demo del navegador.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JLCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULT_SETTINGS = {
    store_name: 'Juana Love Macramé',
    currency: 'EUR',
    locale: 'es-ES',
    timezone: 'Europe/Madrid',
    announcement: 'Envíos a toda España · Hecho a mano',
    intro_style: 'luz',
    banners: '',
    whatsapp: '5492616506848',
    instagram: 'juanalovemacrame',
    email: 'juanalovemacrame@gmail.com',
    pay_paypal: '1',
    pay_bizum: '1',
    bizum_phone: '',
    paypal_me: '', // usuario de PayPal.me: sirve sin conectar la API (se confirma a mano)
    pay_transfer: '1',
    transfer_iban: '',
    transfer_holder: '',
    transfer_discount: '0',
    pay_cash: '1',
    shipping_cost: '4.95',
    free_shipping_from: '80',
    shipping_days: '2 a 4 días laborables',
    pickup_address: 'Recogida en persona, a coordinar por WhatsApp',
    legal_holder: '',
    legal_nif: '',
    legal_address: '',
    // Productos sin stock: se pueden encargar (se tejen a pedido)
    mto_all: '1',
    mto_days: '10 a 15 días',
    // Conversión a dólares en el panel (solo para ver los números): US$ por 1 € y pesos por 1 US$
    usd_per_eur: '',
    ars_per_usd: '',
    // Gift cards: montos que se pueden regalar (separados por coma)
    gift_on: '1',
    gift_amounts: '50, 100, 150',
    ar_gift_amounts: '30000, 60000, 100000',
    // ---- Argentina ----
    region_eu: '1',
    region_ar: '1',
    ar_announcement: 'Envíos a todo el país · Hecho a mano',
    ar_whatsapp: '5492616506848',
    ar_pay_mp: '1',
    ar_mp_link: '',
    ar_pay_transfer: '1',
    ar_transfer_alias: '',
    ar_transfer_cbu: '',
    ar_transfer_holder: '',
    ar_transfer_discount: '10',
    ar_pay_cash: '1',
    ar_shipping_cost: '6500',
    ar_free_shipping_from: '150000',
    ar_shipping_days: '3 a 7 días hábiles',
    ar_pickup_address: 'Retiro en persona, a coordinar por WhatsApp',
    ar_legal_holder: '',
    ar_legal_cuit: '',
    ar_legal_address: '',
    about: 'Cada prenda nace de un proceso artesanal, hecho completamente a mano y con dedicación en cada detalle.\n\nDiseñamos piezas únicas y personalizadas, pensadas especialmente para quien las va a usar. Porque creemos que lo hecho a mano también puede sentirse hecho para vos.\n\nAdemás, todos nuestros diseños pueden realizarse a medida. Consultanos y creamos juntos tu prenda ideal.',
    about_image: '',
    meta_pixel_id: '', // Píxel de Meta (Instagram/Facebook): solo números
    ga4_id: '',        // Google Analytics 4: G-XXXXXXX
    looker_url: '',    // informe de Looker Studio (Google) que se ve en Estadísticas → Google
  };
  const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);
  // Tabla de talles de ejemplo (se edita desde el panel)
  const DEFAULT_CHART = () => ({ id: 1, name: 'Prendas (general)', columns: ['Talle', 'Busto (cm)', 'Cintura (cm)', 'Cadera (cm)'],
    rows: [['S', '80-86', '62-68', '88-94'], ['M', '86-92', '68-74', '94-100'], ['L', '92-98', '74-80', '100-106']],
    note: 'Medí con un centímetro sin ajustar. Si estás entre dos talles, elegí el más grande o mandanos tus medidas y la tejemos a medida.' });
  const REGIONS = {
    eu: { currency: 'EUR', locale: 'es-ES', timezone: 'Europe/Madrid', methods: ['paypal', 'bizum', 'transferencia', 'efectivo'] },
    ar: { currency: 'ARS', locale: 'es-AR', timezone: 'America/Argentina/Buenos_Aires', methods: ['mercadopago', 'transferencia', 'efectivo'] },
  };
  // Datos que no se muestran en la tienda hasta que hay un pedido
  const PRIVATE_KEYS = ['paypal_me', 'transfer_iban', 'transfer_holder', 'bizum_phone', 'ar_transfer_alias', 'ar_transfer_cbu', 'ar_transfer_holder', 'ar_mp_link'];
  const priceKey = r => (r === 'ar' ? 'price_ar' : 'price');
  const compareKey = r => (r === 'ar' ? 'compare_price_ar' : 'compare_price');
  const stockKey = r => (r === 'ar' ? 'stock_ar' : 'stock');

  const now = () => new Date().toISOString();
  const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'producto';
  const clone = x => JSON.parse(JSON.stringify(x));
  const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
  const r2 = n => Math.round(Number(n) * 100) / 100;
  const randomToken = () => {
    const a = new Uint8Array(24);
    (globalThis.crypto || require('crypto').webcrypto).getRandomValues(a);
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  };
  const safeEqual = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
  const dayIn = (iso, tz) => { try { return new Date(iso).toLocaleDateString('sv-SE', { timeZone: tz }); } catch { return iso.slice(0, 10); } };

  class HttpError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

  function seed(img) {
    const sizes = (a, b, c) => [{ name: 'S', size: 'S', color: '', stock: a, stock_ar: a }, { name: 'M', size: 'M', color: '', stock: b, stock_ar: b }, { name: 'L', size: 'L', color: '', stock: c, stock_ar: c }];
    const combo = (color, a, b, c) => sizes(a, b, c).map(v => ({ ...v, color, name: color + ' / ' + v.size }));
    return {
      version: 2,
      seq: { product: 3, category: 6, order: 1000 },
      categories: [
        { id: 1, name: 'Colección 2026', slug: 'coleccion-2026', position: 0, parent_id: null },
        { id: 2, name: 'Tops', slug: 'tops', position: 1, parent_id: 1 },
        { id: 3, name: 'Faldas', slug: 'faldas', position: 2, parent_id: 1 },
        { id: 4, name: 'Hombreras', slug: 'hombreras', position: 3, parent_id: 1 },
        { id: 5, name: 'Sets', slug: 'sets', position: 4, parent_id: 1 },
        { id: 6, name: 'Accesorios', slug: 'accesorios', position: 5, parent_id: null },
      ],
      giftcards: [],
      sizecharts: [DEFAULT_CHART()],
      products: [
        { id: 3, name: 'Red Médano', slug: 'red-medano', description: 'Pieza de red camel para usar sobre blazer, short o bikini. El básico más versátil de la colección.\n\n• 100% algodón\n• Talla única\n• Lavar a mano', price: 52, compare_price: null, price_ar: 54000, compare_price_ar: null, category_id: 6, images: [img + 'seed-3.webp'], variants: [{ name: 'Única', size: 'Única', color: '', stock: 6, stock_ar: 5 }], stock: null, stock_ar: null, sku: 'JL-003', visible: true, featured: true, created_at: now() },
        { id: 2, name: 'Top Cacao con flecos', slug: 'top-cacao', description: 'Top de macramé color cacao con nudos en rombo y flecos asimétricos. Ideal sobre pantalón palazzo o falda.\n\n• Hilo de algodón peinado\n• Tejido a mano\n• Lavar a mano', price: 64, compare_price: 72, price_ar: 68000, compare_price_ar: 76000, category_id: 2, images: [img + 'seed-1.webp'], variants: [...combo('Cacao', 2, 3, 1), ...combo('Natural', 1, 2, 0)], colors: [{ name: 'Cacao', hex: '#5B3A29', image: img + 'seed-1.webp' }, { name: 'Natural', hex: '#E3D3BC', image: '' }], stock: null, stock_ar: null, sku: 'JL-002', visible: true, featured: true, created_at: now() },
        { id: 1, name: 'Vestido Duna', slug: 'vestido-duna', description: 'Vestido largo de red anudada a mano en hilo de algodón color arena. Flecos largos que se mueven al caminar. Úsalo sobre un conjunto negro o un bikini.\n\n• 100% algodón\n• Talla única ajustable\n• Lavar a mano en agua fría', price: 89, compare_price: null, price_ar: 95000, compare_price_ar: null, category_id: 1, images: [img + 'seed-2.webp'], variants: [{ name: 'Única', size: 'Única', color: '', stock: 4, stock_ar: 3 }], stock: null, stock_ar: null, sku: 'JL-001', mto_mode: 'default', mto_days: '', visible: true, featured: true, created_at: now() },
      ],
      orders: [],
      sessions: [],
      settings: {
        ...DEFAULT_SETTINGS,
        banners: JSON.stringify([
          { image: img + 'hero-1.webp', l1: 'Juana Love', l2: 'Macramé', l3: 'Colección 2026' },
          { image: img + 'hero-2.webp', l1: 'Hecho a mano', l2: 'Hilos naturales', l3: 'Verano' },
          { image: img + 'hero-3.webp', l1: 'Tejido nudo a nudo', l2: 'Línea Noche', l3: 'Nuevos ingresos' },
        ]),
      },
    };
  }

  /**
   * storage: { getJSON(key), setJSON(key, value), putFile(key, Uint8Array, type) -> url }
   * paypal:  { clientId, secret, env: 'sandbox' | 'live' } (opcional)
   */
  function createApi({ storage, adminPassword, paypal = {}, mail = {}, mp = {}, imgBase = '/img/', demo = false, fetchFn }) {
    const doFetch = fetchFn || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
    const ppReady = !!(paypal.clientId && paypal.secret);
    const mailReady = !!mail.apiKey; // Resend (resend.com): mails automáticos a la clienta y a la tienda
    const mpReady = !!mp.token;     // Mercado Pago Checkout Pro: cobra y confirma el pago solo
    const ppBase = paypal.env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

    // Si el almacenamiento soporta versiones (Netlify Blobs), cada guardado verifica que nadie
    // haya guardado en el medio; si chocan dos compras a la vez, se reintenta con los datos frescos.
    const VER = typeof Symbol === 'function' ? Symbol('version') : '__version';
    const versioned = typeof storage.getVersioned === 'function';
    class Conflict extends Error {}
    async function load() {
      let db, version = null;
      if (versioned) ({ value: db, version } = await storage.getVersioned('db'));
      else db = await storage.getJSON('db');
      if (!db) db = seed(imgBase);
      db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
      if (!Array.isArray(db.giftcards)) db.giftcards = [];
      if (!Array.isArray(db.promos)) db.promos = [];
      if (!Array.isArray(db.optouts)) db.optouts = []; // emails dados de baja de las promos
      if (!Array.isArray(db.sizecharts)) db.sizecharts = [DEFAULT_CHART()]; // tablas de talles
      db.seq.sizechart = db.seq.sizechart || db.sizecharts.reduce((m, x) => Math.max(m, x.id), 0);
      db.seq.promo = db.seq.promo || db.promos.reduce((m, x) => Math.max(m, x.id), 0);
      db.categories.forEach(c => { if (c.parent_id === undefined) c.parent_id = null; });
      if (/"l2":"Vestido Marea"/.test(db.settings.banners || '')) db.settings.banners = db.settings.banners.replace('"l2":"Vestido Marea"', '"l2":"Hilos naturales"'); // texto de ejemplo viejo
      if (!db.settings.intro_v5) { if (['arena', 'palabras', 'ninguna'].includes(db.settings.intro_style)) db.settings.intro_style = 'luz'; db.settings.intro_v5 = '1'; } // entrada de luz por defecto
      if (!db.settings.intro_v6) { db.settings.intro_style = 'luz'; db.settings.intro_v6 = '1'; } // pasa a la entrada de luz también a las tiendas que tenían el tejido
      if (!db.settings.cats_v2) { // menú nuevo: Colección 2026 (Tops, Faldas, Hombreras, Sets) + Accesorios
        const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
        const ensure = (name, parent_id) => {
          let c = db.categories.find(x => norm(x.name) === norm(name));
          if (!c) { c = { id: ++db.seq.category, name, slug: uniqueSlug(db.categories, name), position: 0, parent_id }; db.categories.push(c); }
          else c.parent_id = parent_id;
          return c;
        };
        db.seq.category = Math.max(db.seq.category || 0, ...db.categories.map(c => c.id));
        const col = ensure('Colección 2026', null);
        const subs = ['Tops', 'Faldas', 'Hombreras', 'Sets'].map(n => ensure(n, col.id));
        const acc = ensure('Accesorios', null);
        const keep = new Set([col, ...subs, acc].map(c => c.id));
        const extra = [];
        db.categories = db.categories.filter(c => {
          if (keep.has(c.id)) return true;
          if (db.products.some(p => p.category_id == c.id)) { c.parent_id = col.id; extra.push(c); return true; } // tiene productos: pasa dentro de Colección 2026
          return false; // categoría vieja vacía: se quita
        });
        [col, ...subs, ...extra, acc].forEach((c, i) => { c.position = i; });
        db.settings.cats_v2 = '1';
      }
      if (!db.settings.about_v2) { // texto e imagen de "Nosotras"
        if (/^Juana Love nace del amor/.test(db.settings.about || '')) db.settings.about = DEFAULT_SETTINGS.about;
        if (!db.settings.about_image) db.settings.about_image = imgBase + 'nosotras.webp';
        db.settings.about_v2 = '1';
      }
      if (db.settings.email === 'hola@juanalove.com') db.settings.email = 'juanalovemacrame@gmail.com'; // email de ejemplo viejo
      for (const k of ['whatsapp', 'ar_whatsapp']) if (['34600000000', '5491100000000'].includes(db.settings[k])) db.settings[k] = '5492616506848'; // números de ejemplo viejos
      if (db.settings.instagram === 'juanalove.macrame') db.settings.instagram = 'juanalovemacrame'; // usuario de ejemplo viejo
      Object.defineProperty(db, VER, { value: version, writable: true, enumerable: false });
      return db;
    }
    async function save(db) {
      if (!versioned) return storage.setJSON('db', db);
      const v = await storage.setVersioned('db', db, db[VER]);
      if (v === false) throw new Conflict('conflict');
      db[VER] = v;
    }
    // Para cambios después de una llamada externa (PayPal): recarga y aplica de nuevo si hubo choque.
    async function mutate(fn) {
      for (let i = 0; ; i++) {
        const db = await load(); const r = fn(db);
        try { await save(db); return r; } catch (e) { if (!(e instanceof Conflict) || i >= 5) throw e; }
      }
    }

    // Subcategorías: un solo nivel (Colección 2026 › Tops)
    const parentOf = (db, v, selfId) => { const pid = num(v); if (!pid) return null; const pc = db.categories.find(c => c.id === pid);
      if (!pc || pid === selfId || pc.parent_id) throw new HttpError('Elige una categoría principal válida.'); return pid; };
    const catOf = (db, p) => db.categories.find(c => c.id == p.category_id);
    const totalStock = (p, r = 'eu') => { const k = stockKey(r); return p.variants.length
      ? p.variants.reduce((a, v) => a + (v[k] == null ? Infinity : Number(v[k])), 0)
      : (p[k] == null ? Infinity : Number(p[k])); };
    // Se vende en una región si está marcado para mostrarse ahí y tiene precio
    const sellsIn = (p, r) => p['show_' + r] !== false && Number(p[priceKey(r)]) > 0;
    // ¿Se puede encargar sin stock? Cada producto usa la configuración general, o dice sí / no
    const mtoOf = (p, s) => {
      const mode = p.mto_mode || (p.made_to_order ? 'yes' : 'default');
      const on = mode === 'yes' || (mode === 'default' && s.mto_all === '1');
      return { on, days: on ? (mode === 'yes' && p.mto_days ? p.mto_days : s.mto_days || '') : '' };
    };
    const publicProduct = (db, p) => { const c = catOf(db, p), mto = mtoOf(p, db.settings); return { ...clone(p), options: p.options || [], size_chart: clone(db.sizecharts.find(x => x.id === p.size_chart_id) || null), measure_fields: measureFields(db, p), fit_type: fitOf(db, p), sku: undefined, mto_mode: undefined, made_to_order: mto.on, mto_days: mto.days, category_slug: c ? c.slug : null, category_parent_slug: c && c.parent_id ? ((db.categories.find(x => x.id === c.parent_id) || {}).slug || null) : null, category_name: c ? c.name : null,
      sells_eu: sellsIn(p, 'eu'), sells_ar: sellsIn(p, 'ar'), ...(() => { const pe = promoFor(db, p, 'eu'), pa = promoFor(db, p, 'ar'); return { promo_eu: pe, promo_ar: pa, promo_price_eu: promoPrice(p.price, pe, 'eu'), promo_price_ar: promoPrice(p.price_ar, pa, 'ar') }; })(), available_eu: sellsIn(p, 'eu') && (totalStock(p, 'eu') > 0 || mto.on), available_ar: sellsIn(p, 'ar') && (totalStock(p, 'ar') > 0 || mto.on) }; };
    // ---------- Promociones: % de descuento o 2x1, en toda la tienda, por sección o prenda por prenda ----------
    const promoLive = (pr, r) => pr.active && (pr.region === 'all' || pr.region === r)
      && (!pr.starts || dayIn(now(), REGIONS[r].timezone) >= pr.starts) && (!pr.ends || dayIn(now(), REGIONS[r].timezone) <= pr.ends);
    const promoHits = (db, pr, p) => {
      if (pr.scope === 'all') return true;
      if (pr.scope === 'products') return pr.product_ids.includes(p.id);
      const c = catOf(db, p); return !!c && (pr.category_ids.includes(c.id) || (!!c.parent_id && pr.category_ids.includes(c.parent_id)));
    };
    // Si a una prenda le tocan varias promos: gana el % más alto; el 2x1 aplica solo si no tiene % (no se acumulan)
    function promoFor(db, p, r) {
      const live = (db.promos || []).filter(pr => promoLive(pr, r) && promoHits(db, pr, p));
      const pct = live.filter(pr => pr.type === 'pct').sort((a, b) => b.value - a.value)[0];
      if (pct) return { id: pct.id, type: 'pct', pct: pct.value, name: pct.name };
      const x2 = live.find(pr => pr.type === '2x1');
      return x2 ? { id: x2.id, type: '2x1', name: x2.name } : null;
    }
    const promoPrice = (price, pr, r) => price == null || !pr || pr.type !== 'pct' ? price : (r === 'ar' ? Math.round(price * (100 - pr.pct) / 100) : r2(price * (100 - pr.pct) / 100));
    // 2x1: por cada promo, las unidades se ordenan de mayor a menor precio y se regala cada segunda (siempre se cobra la más cara)
    function twoForOne(units) {
      const g = {};
      for (const u of units) (g[u.id] = g[u.id] || { name: u.name, prices: [] }).prices.push(u.price);
      return Object.values(g).map(x => ({ name: x.name, amount: r2(x.prices.sort((a, b) => b - a).filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0)) })).filter(x => x.amount > 0);
    }
    // Desde la ficha de la prenda: marcar en qué promos "prenda por prenda" entra
    function setProductPromos(db, id, list) {
      if (!Array.isArray(list)) return;
      const want = new Set(list.map(Number));
      for (const pr of db.promos) if (pr.scope === 'products') {
        const has = pr.product_ids.includes(id);
        if (want.has(pr.id) && !has) pr.product_ids.push(id);
        if (!want.has(pr.id) && has) pr.product_ids = pr.product_ids.filter(x => x !== id);
      }
    }
    function promoFields(db, b) {
      const type = b.type === '2x1' ? '2x1' : 'pct';
      const value = type === 'pct' ? Math.round(num(b.value) || 0) : 0;
      if (type === 'pct' && (value < 1 || value > 90)) throw new HttpError('El descuento tiene que ser entre 1% y 90%.');
      const scope = ['all', 'categories', 'products'].includes(b.scope) ? b.scope : 'all';
      const ids = (v, list) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(id => list.some(x => x.id === id)))];
      const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
      const f = {
        name: String(b.name || '').trim().slice(0, 60) || (type === '2x1' ? '2x1' : `${value}% OFF`),
        type, value, scope,
        category_ids: scope === 'categories' ? ids(b.category_ids, db.categories) : [],
        product_ids: scope === 'products' ? ids(b.product_ids, db.products) : [],
        region: ['all', 'eu', 'ar'].includes(b.region) ? b.region : 'all',
        starts: date(b.starts), ends: date(b.ends), active: b.active !== false,
      };
      if (scope === 'categories' && !f.category_ids.length) throw new HttpError('Elige al menos una sección.');
      if (scope === 'products' && !f.product_ids.length) throw new HttpError('Elige al menos una prenda.');
      if (f.starts && f.ends && f.ends < f.starts) throw new HttpError('La fecha de fin es anterior a la de inicio.');
      return f;
    }
    const uniqueSlug = (list, base, id) => { let s = slugify(base), i = 2; while (list.some(x => x.slug === s && x.id != id)) s = slugify(base) + '-' + i++; return s; };
    const enabledRegions = s => Object.keys(REGIONS).filter(r => s['region_' + r] !== '0');
    const enabledPayments = (s, r = 'eu') => r === 'ar'
      ? REGIONS.ar.methods.filter(m => ({ mercadopago: s.ar_pay_mp === '1', transferencia: s.ar_pay_transfer === '1', efectivo: s.ar_pay_cash === '1' })[m])
      : REGIONS.eu.methods.filter(m => ({ paypal: s.pay_paypal === '1' && (ppReady || demo || !!ppMeUser(s)), bizum: s.pay_bizum === '1', transferencia: s.pay_transfer === '1', efectivo: s.pay_cash === '1' })[m]);
    // Configuración de una región, sin datos privados (para la tienda)
    const regionView = (s, r) => {
      const a = r === 'ar', g = k => s[(a ? 'ar_' : '') + k];
      return {
        region: r, ...REGIONS[r], methods: undefined,
        announcement: g('announcement'), whatsapp: g('whatsapp'),
        shipping_cost: g('shipping_cost'), free_shipping_from: g('free_shipping_from'), shipping_days: g('shipping_days'), pickup_address: g('pickup_address'),
        transfer_discount: g('transfer_discount'),
        payments: enabledPayments(s, r),
        gift_amounts: s.gift_on === '1' ? giftAmounts(s, r) : [],
        legal: a ? { holder: s.ar_legal_holder, id: s.ar_legal_cuit, address: s.ar_legal_address } : { holder: s.legal_holder, id: s.legal_nif, address: s.legal_address },
      };
    };
    const giftAmounts = (s, r) => String(s[(r === 'ar' ? 'ar_' : '') + 'gift_amounts'] || '').split(/[,;\s]+/).map(Number).filter(n => n > 0).map(r2).slice(0, 8);
    // Gift cards: un código vale cuando su pedido está pagado (o si la cargaron a mano en el panel)
    const giftCode = () => { const t = randomToken().toUpperCase(); return `JL-${t.slice(0, 4)}-${t.slice(4, 8)}`; };
    const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const findGift = (db, code) => db.giftcards.find(g => normCode(g.code) === normCode(code));
    const giftState = (db, g) => {
      if (!g.manual) { const o = db.orders.find(o => o.number === g.order_number); if (!o || o.status === 'cancelada') return 'anulada'; if (o.payment_status !== 'pagado') return 'pendiente'; }
      return g.balance > 0 ? 'activa' : 'usada';
    };
    // PayPal.me: acepta "juanalove", "@juanalove" o el link completo
    const ppMeUser = s => (String(s.paypal_me || '').trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me\/)?@?([A-Za-z0-9]{1,40})\/?$/) || [])[1] || '';
    const ppMeLink = (s, o) => ppMeUser(s) ? `https://paypal.me/${ppMeUser(s)}/${o.total.toFixed(2)}${o.currency === 'EUR' ? 'EUR' : o.currency}` : '';
    const paymentInfo = (s, o) => o.region === 'ar'
      ? { method: o.payment_method, alias: s.ar_transfer_alias, cbu: s.ar_transfer_cbu, holder: s.ar_transfer_holder, mp_link: s.ar_mp_link, mp_ready: mpReady, demo }
      : { method: o.payment_method, bizum_phone: s.bizum_phone, iban: s.transfer_iban, holder: s.transfer_holder, paypal_client_id: ppReady ? paypal.clientId : '', paypal_me: ppReady ? '' : ppMeLink(s, o), demo };

    function restock(db, o) {
      const k = stockKey(o.region);
      if (o.gift_code && o.gift_applied) { const g = findGift(db, o.gift_code); if (g) g.balance = r2(g.balance + o.gift_applied); }
      for (const it of o.items) {
        if (it.made_to_order || it.gift) continue; // lo encargado y las gift cards no salen del stock
        const p = db.products.find(p => p.id === it.product_id); if (!p) continue;
        if (p.variants.length) { const v = p.variants.find(v => v.name === it.variant); if (v && v[k] != null) v[k] = Number(v[k]) + it.qty; }
        else if (p[k] != null) p[k] = Number(p[k]) + it.qty;
      }
    }

    // Medidas que se piden según el tipo de prenda (asistente de talles)
    // [clave, nombre, unidad, cómo medirse]
    const MF = {
      altura: ['Altura', 'cm', ''], peso: ['Peso', 'kg', ''],
      busto: ['Contorno de busto', 'cm', 'Alrededor de la parte más saliente del pecho, con la cinta derecha.'],
      bajo_busto: ['Contorno bajo busto', 'cm', 'Justo debajo del pecho, donde va el corpiño.'],
      espalda: ['Ancho de espalda', 'cm', 'Por la espalda, de axila a axila.'],
      cintura: ['Contorno de cintura', 'cm', 'En la parte más angosta, un poco arriba del ombligo.'],
      cadera: ['Contorno de cadera', 'cm', 'En la parte más ancha de la cola, con los pies juntos.'],
      largo: ['Largo deseado', 'cm', 'Desde la cintura hasta donde querés que llegue.'],
      hombros: ['De hombro a hombro', 'cm', 'Por la espalda, de la punta de un hombro a la punta del otro.'],
      brazo: ['Contorno de brazo', 'cm', 'En la parte más ancha del brazo, arriba del codo.'],
    };
    const FIT_KEYS = {
      superior: ['busto', 'bajo_busto', 'espalda', 'cintura'],
      inferior: ['cintura', 'cadera', 'largo'],
      set: ['busto', 'bajo_busto', 'espalda', 'cintura', 'cadera', 'largo'],
      hombreras: ['hombros', 'brazo', 'busto'],
      ninguna: [],
    };
    const FIT_TYPES = Object.keys(FIT_KEYS);
    // Tipo de prenda: el elegido en el producto o, si no, se adivina por el nombre y la categoría
    function fitOf(db, p) {
      if (FIT_TYPES.includes(p.fit_type)) return p.fit_type;
      const c = catOf(db, p), t = (p.name + ' ' + (c ? c.name : '')).toLowerCase();
      if (/hombrer/.test(t)) return 'hombreras';
      if (/accesor|bols|aro|collar|pulser|cartera|cintur[oó]n|vincha/.test(t)) return 'ninguna';
      if (/set|conjunto|vestido|enterito|mono/.test(t)) return 'set';
      if (/fald|pollera|short|pantal|bikini abajo/.test(t)) return 'inferior';
      return 'superior';
    }
    function measureFields(db, p) {
      const f = fitOf(db, p);
      if (f === 'ninguna' || p.ask_measures === false) return []; // apagado en el producto: no se piden medidas
      return ['altura', 'peso', ...FIT_KEYS[f]].map(k => ({ key: k, name: MF[k][0], unit: MF[k][1], help: MF[k][2] }));
    }
    const FIT_PREFS = ['Muy ajustada', 'Ajustada', 'Normal', 'Suelta', 'Muy suelta'];
    const measuresText = m => [...(m.values || []).filter(x => x.value).map(x => `${x.name} ${x.value}${x.unit ? ' ' + x.unit : ''}`), m.fit ? 'Calce: ' + m.fit.toLowerCase() : '', m.recommended ? 'Talle sugerido: ' + m.recommended : ''].filter(Boolean).join(' · ');
    function chartFields(b) {
      const columns = (Array.isArray(b.columns) ? b.columns : []).map(c => String(c).trim().slice(0, 30)).slice(0, 8);
      if (columns.length < 2 || !columns.every(Boolean)) throw new HttpError('Poné nombre a todas las columnas (mínimo 2).');
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 30).map(r => columns.map((_, i) => String((r || [])[i] ?? '').trim().slice(0, 30))).filter(r => r.some(Boolean));
      return { name: String(b.name || '').trim().slice(0, 60) || 'Tabla de talles', columns, rows, note: String(b.note || '').slice(0, 600) };
    }
    function productFields(db, b, id) {
      return {
        name: String(b.name || '').trim().slice(0, 200) || 'Producto sin nombre',
        slug: uniqueSlug(db.products, b.slug || b.name, id),
        description: String(b.description || '').slice(0, 5000),
        price: r2(num(b.price) || 0),
        compare_price: num(b.compare_price) == null ? null : r2(num(b.compare_price)),
        price_ar: num(b.price_ar) == null ? null : r2(num(b.price_ar)),
        compare_price_ar: num(b.compare_price_ar) == null ? null : r2(num(b.compare_price_ar)),
        category_id: num(b.category_id),
        images: (Array.isArray(b.images) ? b.images : []).map(String).slice(0, 20),
        variants: (Array.isArray(b.variants) ? b.variants : []).filter(v => String(v.name || '').trim())
          .map(v => ({ name: String(v.name).trim().slice(0, 80), color: String(v.color || '').trim().slice(0, 40), size: String(v.size ?? (v.color ? '' : v.name)).trim().slice(0, 40), stock: num(v.stock), stock_ar: num(v.stock_ar) }))
          .filter((v, i, a) => a.findIndex(x => x.name === v.name) === i),
        // Colores del producto: nombre, muestra (#hex) y foto que se muestra al elegirlo
        colors: (Array.isArray(b.colors) ? b.colors : []).filter(c => String(c.name || '').trim()).slice(0, 20)
          .map(c => ({ name: String(c.name).trim().slice(0, 40), hex: /^#[0-9a-f]{6}$/i.test(c.hex || '') ? c.hex : '', image: String(c.image || '').slice(0, 1000) })),
        // Características que elige la clienta (ej: Hilo → Algodón / Poliéster)
        options: (Array.isArray(b.options) ? b.options : []).slice(0, 6)
          .map(o => ({ name: String(o.name || '').trim().slice(0, 40), values: [...new Set((Array.isArray(o.values) ? o.values : String(o.values || '').split(',')).map(v => String(v).trim().slice(0, 40)).filter(Boolean))].slice(0, 12) }))
          .filter(o => o.name && o.values.length),
        size_chart_id: db.sizecharts.some(c => c.id === num(b.size_chart_id)) ? num(b.size_chart_id) : null,
        custom_size: !!b.custom_size, // la clienta puede mandar sus medidas y se teje a medida
        fit_type: FIT_TYPES.includes(b.fit_type) ? b.fit_type : '',
        ask_measures: b.ask_measures !== false, // pedir medidas al terminar la compra // vacío = se adivina por nombre/categoría
        stock: num(b.stock),
        stock_ar: num(b.stock_ar),
        sku: String(b.sku || '').slice(0, 60),
        mto_mode: ['default', 'yes', 'no'].includes(b.mto_mode) ? b.mto_mode : (b.made_to_order ? 'yes' : 'default'),
        made_to_order: b.mto_mode === 'yes' || (!b.mto_mode && !!b.made_to_order),
        mto_days: String(b.mto_days || '').trim().slice(0, 60),
        visible: b.visible !== false,
        show_eu: b.show_eu !== false,
        show_ar: b.show_ar !== false,
        featured: !!b.featured,
      };
    }

    // ---------- PayPal ----------
    async function ppToken() {
      const r = await doFetch(ppBase + '/v1/oauth2/token', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + btoa(paypal.clientId + ':' + paypal.secret), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials',
      });
      const j = await r.json();
      if (!r.ok) throw new HttpError('No se pudo conectar con PayPal', 502);
      return j.access_token;
    }
    async function ppCall(path, body) {
      const token = await ppToken();
      const r = await doFetch(ppBase + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data: j };
    }
    // Medidas que manda la clienta (al comprar o después, desde la página de gracias)
    const parseMeasures = (db, p, m) => {
      if (!m || typeof m !== 'object') return null;
      const fields = measureFields(db, p);
      const given = Array.isArray(m.values) ? Object.fromEntries(m.values.map(x => [String(x && x.name), x && x.value])) : {};
      const vals = fields.map(f => ({ name: f.name, unit: f.unit, value: String(given[f.name] || '').replace(/[^\d.,]/g, '').slice(0, 6) })).filter(x => x.value);
      const whatsapp = !!m.whatsapp;
      if (!whatsapp && !vals.length) return null;
      return { values: vals, fit: FIT_PREFS.includes(m.fit) ? m.fit : '', note: String(m.note || '').trim().slice(0, 500), whatsapp };
    };
    const pendingMeasures = (db, o) => (o.items || []).filter(i => {
      if (i.gift || (i.measures && ((i.measures.values || []).length || i.measures.whatsapp))) return false;
      const p = db.products.find(p => p.id === i.product_id);
      return p && measureFields(db, p).length;
    });
    const findOrderByAccess = (db, number, access) => {
      const o = db.orders.find(o => o.number === Number(number));
      if (!o || !access || !safeEqual(o.access, access)) throw new HttpError('Pedido no encontrado', 404);
      return o;
    };

    // ---------- Router ----------
    // ---------- Estadísticas propias (anónimas: sin nombre, email ni IP guardados) ----------
    // Se guarda un resumen por día ("stats-AAAA-MM-DD") que suma visitas, origen, país, dispositivo, etc.
    const SOURCES = ['Instagram', 'Facebook', 'Google', 'TikTok', 'WhatsApp', 'Pinterest', 'YouTube', 'Bing', 'Email', 'Directo', 'Otros'];
    const DEVICES = ['Celular', 'Computadora', 'Tablet'];
    const CHANNELS = ['meta_ads', 'meta_org', 'google_ads', 'google_org', 'otros'];
    const chOf = (ch, src) => CHANNELS.includes(ch) ? ch : src === 'Instagram' || src === 'Facebook' ? 'meta_org' : src === 'Google' ? 'google_org' : 'otros';
    const statDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
    const ipHits = new Map();
    const bump = (o, k, n = 1) => { if (!k) return; if (!(k in o) && Object.keys(o).length >= 400) k = 'Otros'; o[k] = (o[k] || 0) + n; };
    async function statUpdate(fn) {
      const key = 'stats-' + statDay();
      for (let i = 0; i < 5; i++) {
        if (!versioned) { const d = (await storage.getJSON(key).catch(() => null)) || {}; fn(d); await storage.setJSON(key, d); return; }
        const { value, version } = await storage.getVersioned(key);
        const d = value || {}; fn(d);
        if ((await storage.setVersioned(key, d, version)) !== false) return;
        await new Promise(r => setTimeout(r, 15 + Math.random() * 60));
      }
    }
    async function track(b, ip, geo) {
      if (ip) { // tope por IP, para que nadie infle los números
        const t = Date.now(), h = (ipHits.get(ip) || []).filter(x => t - x < 10 * 60e3);
        if (h.length >= 200) return; h.push(t); ipHits.set(ip, h);
        if (ipHits.size > 5000) ipHits.clear();
      }
      const e = String(b.e || ''), path = String(b.path || '/').slice(0, 80);
      if (!['pv', 'engaged', 'time', 'add', 'checkout', 'consent'].includes(e) || !/^\/[\w\-/%.]*$/.test(path)) return;
      await statUpdate(d => {
        for (const k of ['src', 'country', 'city', 'dev', 'pages', 'region', 'adds', 'ch_sess', 'ch_add', 'ch_checkout']) d[k] = d[k] || {};
        const ch = chOf(b.ch, b.src);
        if (e === 'pv') {
          bump(d, 'pv'); bump(d.pages, path);
          if (b.first) {
            bump(d, 'sessions');
            bump(d.src, SOURCES.includes(b.src) ? b.src : 'Otros');
            bump(d.ch_sess, ch);
            bump(d.dev, DEVICES.includes(b.dev) ? b.dev : 'Computadora');
            if (b.region === 'ar' || b.region === 'eu') bump(d.region, b.region);
            const cc = String(geo.country || '').slice(0, 60);
            bump(d.country, cc || 'Desconocido');
            if (geo.city) bump(d.city, `${String(geo.city).slice(0, 50)}${geo.code ? ', ' + String(geo.code).slice(0, 3) : ''}`);
            if (b.ret) bump(d, 'returning');
          }
        }
        if (e === 'engaged') bump(d, 'engaged');
        if (e === 'time') bump(d, 'time', Math.max(0, Math.min(1800, Math.round(Number(b.sec) || 0))));
        if (e === 'add') { bump(d, 'add'); if (b.pid) bump(d.adds, String(parseInt(b.pid, 10) || '')); if (b.first) bump(d.ch_add, ch); }
        if (e === 'checkout') { bump(d, 'checkout'); bump(d.ch_checkout, ch); }
        if (e === 'consent') bump(d, b.v === 'si' ? 'consent_yes' : 'consent_no');
      });
    }

    async function handle({ method = 'GET', path, body = {}, cookies = {}, files = [], ip = '', origin = '', query = {}, geo = null }) {
      const out = { status: 200, body: null, cookies: [] };
      try {
        const M = method.toUpperCase(), retry = !/^\/api\/(paypal|mp)\//.test(path);
        for (let i = 0; ; i++) {
          try { out.cookies = []; out.body = await route(M, path, body || {}, cookies || {}, files || [], out, String(ip || ''), String(origin || ''), query || {}, geo || {}); break; }
          catch (e) { if (!(e instanceof Conflict) || !retry || i >= 5) throw e; await new Promise(r => setTimeout(r, 20 + Math.random() * 80)); }
        }
      } catch (e) {
        out.status = e.status || 500;
        out.body = { error: e.status ? e.message : 'Error inesperado. Prueba de nuevo.' };
        if (!e.status && typeof console !== 'undefined') console.error(e);
      }
      return out;
    }

    // ---------- Límite de intentos (contra fuerza bruta y pedidos falsos en masa) ----------
    // Solo actúa cuando el servidor informa la IP (Netlify y el servidor local; la demo no).
    async function limited(ip, bucket, max, windowMs, globalMax) {
      if (!ip) return { hit: async () => {} };
      const nowMs = Date.now();
      const rl = (await storage.getJSON('ratelimit').catch(() => null)) || {};
      const keep = t => nowMs - t < windowMs;
      const mine = (rl[bucket + ':' + ip] || []).filter(keep), all = (rl[bucket + ':*'] || []).filter(keep);
      if (mine.length >= max || (globalMax && all.length >= globalMax)) throw new HttpError('Demasiados intentos. Espera unos minutos y prueba de nuevo.', 429);
      return {
        async hit() {
          const cur = (await storage.getJSON('ratelimit').catch(() => null)) || {};
          for (const k of Object.keys(cur)) { cur[k] = (cur[k] || []).filter(t => nowMs - t < 864e5); if (!cur[k].length) delete cur[k]; }
          for (const k of [bucket + ':' + ip, bucket + ':*']) cur[k] = [...(cur[k] || []).filter(keep), nowMs].slice(-500);
          await storage.setJSON('ratelimit', cur).catch(() => {});
        },
      };
    }
    // Huella de la contraseña: si se cambia ADMIN_PASSWORD, todas las sesiones abiertas se cierran
    async function pwPrint() {
      const c = globalThis.crypto || require('crypto').webcrypto;
      const d = await c.subtle.digest('SHA-256', new TextEncoder().encode('jl:' + (adminPassword || '')));
      return Array.from(new Uint8Array(d), x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
    }

    // ---------- Mails automáticos (Resend) ----------
    const escH = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const moneyOf = (v, cur) => { try { return new Intl.NumberFormat(cur === 'ARS' ? 'es-AR' : 'es-ES', { style: 'currency', currency: cur, maximumFractionDigits: cur === 'ARS' ? 0 : 2 }).format(v); } catch { return (cur === 'ARS' ? '$ ' : '') + v + (cur === 'ARS' ? '' : ' €'); } };
    async function sendMail(to, subject, html, replyTo) {
      if (!mailReady || !doFetch || !to) return false;
      try {
        const r = await doFetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: 'Bearer ' + mail.apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: mail.from || 'Juana Love Macramé <pedidos@juanalovemacrame.com>', to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
        });
        if (!r.ok && typeof console !== 'undefined') console.error('Resend', r.status, await r.text().catch(() => ''));
        return r.ok;
      } catch (e) { if (typeof console !== 'undefined') console.error('Resend', e); return false; }
    }
    function orderMailHtml(db, o, kind, origin) {
      const s = regionView(db.settings, o.region || 'eu'), ar = o.region === 'ar', cur = o.currency;
      const T = (a, e) => ar ? a : e, $m = v => escH(moneyOf(v, cur)), first = escH(String(o.customer_name).split(' ')[0]);
      const p = paymentInfo(db.settings, o), paid = o.payment_status === 'pagado', ref = `Pedido ${o.number}`;
      const row = (l, r, b) => `<tr><td style="padding:6px 0;color:#6b5a4c">${l}</td><td style="padding:6px 0;text-align:right;${b ? 'font-weight:bold;font-size:16px;color:#2b1d14' : ''}">${r}</td></tr>`;
      const items = o.items.map(i => `<tr><td style="padding:10px 0;border-bottom:1px solid #eadfd2">${i.qty} × ${escH(i.name)}${i.variant ? ` <span style="color:#8a7866">(${escH(i.variant)})</span>` : ''}${(i.options || []).map(x => `<br><span style="color:#8a7866;font-size:13px">${escH(x.name)}: ${escH(x.value)}</span>`).join('')}${i.measures ? `<br><span style="color:#6b5a4c;font-size:13px">${i.custom ? `<b>${T('A tu medida', 'A tu medida')}</b><br>` : ''}${measuresText(i.measures) ? `<b>${T('Tus medidas', 'Tus medidas')}:</b> ${escH(measuresText(i.measures))}` : ''}${i.measures.whatsapp ? `<br><b style="color:#a0693f">${T('Pendiente: mandanos tus medidas por WhatsApp', 'Pendiente: envíanos tus medidas por WhatsApp')}${s.whatsapp ? ` (<a href="https://wa.me/${escH(s.whatsapp)}?text=${encodeURIComponent(`Hola! Te paso mis medidas para la compra #${o.number} (${i.name})`)}" style="color:#a0693f">${T('abrir WhatsApp', 'abrir WhatsApp')}</a>)` : ''}</b>` : ''}${i.measures.note ? `<br><i>“${escH(i.measures.note)}”</i>` : ''}</span>` : ''}${i.made_to_order ? `<br><span style="color:#a0693f;font-size:13px">${T('Por encargo', 'Por encargo')} · ${escH(i.mto_days || '')}</span>` : ''}</td><td style="padding:10px 0;border-bottom:1px solid #eadfd2;text-align:right">${$m(i.price * i.qty)}</td></tr>`).join('');
      const totals = row('Subtotal', $m(o.subtotal)) + (o.promo_lines || []).map(l => row(`Promo ${escH(l.name)}`, '−' + $m(l.amount))).join('') + (o.discount ? row(T('Descuento', 'Descuento'), '−' + $m(o.discount)) : '') + (o.shipping_method === 'envio' ? row(T('Envío', 'Envío'), o.shipping_cost ? $m(o.shipping_cost) : 'Gratis') : '') + (o.gift_applied ? row('Gift card', '−' + $m(o.gift_applied)) : '') + row('Total', $m(o.total), true);
      const box = h => `<div style="background:#f3ece3;border-radius:10px;padding:16px 18px;margin:18px 0;line-height:1.6">${h}</div>`;
      let pay = '';
      if (kind === 'created' && !paid) {
        if (o.payment_method === 'transferencia') pay = box(ar
          ? `<b>Transferí ${$m(o.total)} a:</b><br>Alias: <b>${escH(p.alias || '—')}</b>${p.cbu ? `<br>CBU/CVU: <b>${escH(p.cbu)}</b>` : ''}${p.holder ? `<br>Titular: ${escH(p.holder)}` : ''}<br><br>Mandanos el comprobante por WhatsApp${s.whatsapp ? ` al <a href="https://wa.me/${escH(s.whatsapp)}">+${escH(s.whatsapp)}</a>` : ''} o respondiendo este mail.`
          : `<b>Transfiere ${$m(o.total)} a:</b><br>IBAN: <b>${escH(p.iban || '—')}</b>${p.holder ? `<br>Titular: ${escH(p.holder)}` : ''}<br>Concepto: <b>${escH(ref)}</b><br><br>Envíanos el justificante por WhatsApp${s.whatsapp ? ` al <a href="https://wa.me/${escH(s.whatsapp)}">+${escH(s.whatsapp)}</a>` : ''} o respondiendo a este email.`);
        else if (o.payment_method === 'bizum') pay = box(`<b>Envía ${$m(o.total)} por Bizum a:</b><br>Teléfono: <b>${escH(p.bizum_phone || '—')}</b><br>Concepto: <b>${escH(ref)}</b>`);
        else if (o.payment_method === 'mercadopago') pay = box(`<b>Pagá ${$m(o.total)} con Mercado Pago.</b><br>${mpReady && origin ? `Si no terminaste el pago, hacelo desde acá:<br><br><a href="${escH(origin)}/?pagar=${o.number}&k=${escH(o.access)}" style="display:inline-block;background:#009EE3;color:#fff;padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:bold">Pagar con Mercado Pago</a>` : p.mp_link ? `<a href="${escH(p.mp_link)}">Pagar con Mercado Pago</a> (monto exacto ${$m(o.total)}, detalle "${escH(ref)}").` : 'Te mandamos el link de pago por WhatsApp.'}`);
        else if (o.payment_method === 'paypal') pay = box(p.paypal_me ? `<b>Paga ${$m(o.total)} con PayPal:</b><br><br><a href="${escH(p.paypal_me)}" style="display:inline-block;background:#FFC439;color:#111;padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:bold">Pagar con PayPal</a><br><br>En la nota pon "${escH(ref)}". Cuando lo recibamos, te confirmamos el pedido.` : `<b>Pago con PayPal pendiente.</b><br>Si no se completó, escríbenos y te enviamos un enlace de pago.`);
        else if (o.payment_method === 'efectivo') pay = box(T(`Pagás ${$m(o.total)} en efectivo al retirar. Te escribimos para coordinar.`, `Pagas ${$m(o.total)} en efectivo al recoger. Te escribimos para coordinar.`));
      }
      const pend = kind !== 'shipped' && o.status !== 'cancelada' ? pendingMeasures(db, o) : [];
      const measBox = pend.length ? box(`<b>${T('¿Todavía no nos mandaste tus medidas?', '¿Todavía no nos has enviado tus medidas?')}</b><br>${T('Las necesitamos para confeccionar', 'Las necesitamos para confeccionar')} ${escH([...new Set(pend.map(i => i.name))].join(', '))}. ${T('Pasanos tu altura, peso y las medidas que te pedimos, y cómo te gusta que te quede.', 'Envíanos tu altura, peso y las medidas que te pedimos, y cómo te gusta que te quede.')}<br><br>${origin ? `<a href="${escH(origin)}/?medidas=${o.number}&k=${escH(o.access)}" style="display:inline-block;background:#2b1d14;color:#fff;padding:11px 20px;border-radius:6px;text-decoration:none">${T('Cargar mis medidas', 'Cargar mis medidas')}</a>&nbsp; ` : ''}${s.whatsapp ? `<a href="https://wa.me/${escH(s.whatsapp)}?text=${encodeURIComponent(`¡Hola! Te paso mis medidas para la compra #${o.number}:\nAltura: \nPeso: \nBusto: \nCintura: \nCadera: `)}" style="color:#a0693f">${T('o mandalas por WhatsApp', 'o envíalas por WhatsApp')}</a>` : ''}<br><span style="color:#8a7866;font-size:13px">${T('También podés responder este mail con tus medidas.', 'También puedes responder a este email con tus medidas.')}</span>`) : '';
      const gifts = (db.giftcards || []).filter(g => g.order_number === o.number && !g.manual);
      const giftBox = paid && gifts.length && kind !== 'shipped' ? box(`<b>${gifts.length > 1 ? T('Tus gift cards', 'Tus gift cards') : T('Tu gift card', 'Tu gift card')}</b>${gifts.map(g => `<br><br>Código: <b style="font-family:monospace;font-size:17px;letter-spacing:1px">${escH(g.code)}</b> · ${$m(g.amount)}${g.to ? `<br>Para: ${escH(g.to)}` : ''}${g.message ? `<br>Mensaje: “${escH(g.message)}”` : ''}`).join('')}<br><br>${T('Se usa poniendo el código al finalizar la compra en', 'Se usa poniendo el código al finalizar la compra en')} ${origin ? `<a href="${escH(origin)}">${escH(origin.replace(/^https?:\/\//, ''))}</a>` : 'la tienda'}.`) : '';
      const ship = o.shipping_method === 'envio' ? `${T('Envío a', 'Envío a')}: ${escH([o.address, o.city, o.province, o.zip].filter(Boolean).join(', '))}` : o.shipping_method === 'recogida' ? T('Retiro en persona: te escribimos para coordinar.', 'Recogida en persona: te escribimos para coordinar.') : '';
      const head = {
        created: paid ? [`¡Gracias por tu compra, ${first}!`, T('Recibimos tu pedido y tu pago. Ya lo estamos preparando.', 'Hemos recibido tu pedido y tu pago. Ya lo estamos preparando.')] : [`¡Gracias por tu compra, ${first}!`, T('Recibimos tu pedido. Te dejamos el detalle y cómo pagarlo.', 'Hemos recibido tu pedido. Te dejamos el detalle y cómo pagarlo.')],
        paid: [T('¡Recibimos tu pago!', '¡Hemos recibido tu pago!'), T(`Gracias, ${first}. Tu pedido #${o.number} ya está confirmado y lo estamos preparando.`, `Gracias, ${first}. Tu pedido #${o.number} ya está confirmado y lo estamos preparando.`)],
        shipped: [T('¡Tu pedido está en camino!', '¡Tu pedido está en camino!'), T(`${first}, despachamos tu pedido #${o.number}. Cualquier duda, escribinos.`, `${first}, hemos enviado tu pedido #${o.number}. Cualquier duda, escríbenos.`)],
      }[kind];
      return `<!doctype html><html><body style="margin:0;background:#f6f1ea;font-family:Helvetica,Arial,sans-serif;color:#2b1d14">
<div style="max-width:560px;margin:0 auto;padding:28px 18px">
<div style="text-align:center;font-family:Georgia,serif;font-size:26px;margin-bottom:22px">Juana Love <i style="font-size:15px;color:#a0693f">macramé</i></div>
<div style="background:#fff;border-radius:12px;padding:26px 24px">
<p style="color:#8a7866;margin:0 0 6px;font-size:13px;letter-spacing:1px;text-transform:uppercase">Pedido #${o.number}</p>
<h1 style="font-family:Georgia,serif;font-weight:normal;font-size:26px;margin:0 0 10px">${head[0]}</h1>
<p style="margin:0;line-height:1.6">${head[1]}</p>
${pay}${giftBox}${measBox}
<table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:15px">${items}</table>
<table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:15px">${totals}</table>
${ship ? `<p style="margin:18px 0 0;color:#6b5a4c;font-size:14px">${ship}</p>` : ''}
${o.items.some(i => i.made_to_order) ? `<p style="margin:10px 0 0;color:#6b5a4c;font-size:14px">${T('Las piezas por encargo se empiezan a tejer cuando se acredita el pago.', 'Las piezas por encargo se empiezan a tejer cuando se confirma el pago.')}</p>` : ''}
</div>
<p style="text-align:center;color:#8a7866;font-size:13px;line-height:1.6;margin-top:20px">${T('¿Tenés alguna pregunta? Respondé este mail', '¿Tienes alguna pregunta? Responde a este email')}${s.whatsapp ? ` o escribinos por <a href="https://wa.me/${escH(s.whatsapp)}?text=${encodeURIComponent(`Hola! Tengo una consulta sobre mi compra #${o.number}`)}" style="color:#a0693f">WhatsApp</a>` : ''} ${T('con tu número de compra', 'con tu número de compra')} <b>#${o.number}</b>.<br>Juana Love Macramé${s.instagram ? ` · <a href="https://instagram.com/${escH(s.instagram)}" style="color:#a0693f">@${escH(s.instagram)}</a>` : ''}</p>
</div></body></html>`;
    }
    // Manda el mail una sola vez por tipo (created / paid / shipped) y avisa a la tienda de cada venta nueva
    async function notify(number, kind, origin) {
      if (!mailReady) return;
      try {
        const db = await load(); const o = db.orders.find(x => x.number === number);
        if (!o || (o.mails || {})[kind]) return;
        const subj = { created: `Gracias por tu compra · Pedido #${o.number}`, paid: `Pago recibido · Pedido #${o.number}`, shipped: `Tu pedido #${o.number} está en camino` }[kind];
        const ok = await sendMail(o.customer_email, subj, orderMailHtml(db, o, kind, origin), db.settings.email);
        if (kind === 'created' && db.settings.email) {
          const cur = o.currency;
          await sendMail(db.settings.email, `Nueva venta #${o.number} · ${moneyOf(o.total, cur)} · ${o.customer_name}`,
            `<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Nueva venta #${o.number} (${o.region === 'ar' ? 'Argentina' : 'Europa'})</h2><p><b>${escH(o.customer_name)}</b> · ${escH(o.customer_email)} · ${escH(o.customer_phone)}</p><p>${o.items.map(i => `${i.qty} × ${escH(i.name)}${i.variant ? ` (${escH(i.variant)})` : ''}${(i.options || []).map(x => ` · ${escH(x.name)}: ${escH(x.value)}`).join('')}${i.made_to_order ? ' · POR ENCARGO' : ''}${i.measures ? `<br>&nbsp;&nbsp;<b>${i.custom ? 'A MEDIDA' : 'MEDIDAS'}:</b> ${escH(measuresText(i.measures))}${i.measures.whatsapp ? ' <b>(las manda por WhatsApp)</b>' : ''}${i.measures.note ? ` · “${escH(i.measures.note)}”` : ''}` : ''}`).join('<br>')}</p><p>Total: <b>${escH(moneyOf(o.total, cur))}</b> · Pago: ${escH(o.payment_method)} (${o.payment_status})</p>${origin ? `<p><a href="${escH(origin)}/admin/#/ventas/${o.id}">Ver en el panel</a></p>` : ''}</div>`);
        }
        if (ok) await mutate(d => { const x = d.orders.find(x => x.number === number); if (x) x.mails = { ...(x.mails || {}), [kind]: now() }; });
      } catch (e) { if (typeof console !== 'undefined') console.error('notify', e); }
    }

    // ---------- Mercado Pago (Checkout Pro) ----------
    async function mpFetch(path, opts = {}) {
      const r = await doFetch('https://api.mercadopago.com' + path, { ...opts, headers: { Authorization: 'Bearer ' + mp.token, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data: j };
    }
    // Consulta el pago en Mercado Pago (nunca confía en lo que manda el navegador) y marca el pedido como pagado
    async function mpApply(paymentId, origin) {
      if (!/^\d{1,20}$/.test(String(paymentId || ''))) return null;
      const r = await mpFetch('/v1/payments/' + paymentId);
      if (!r.ok) throw new HttpError('No se pudo consultar Mercado Pago', 502);
      const pay = r.data, number = Number(pay.external_reference);
      const res = await mutate(d => {
        const o = d.orders.find(x => x.number === number && x.region === 'ar');
        if (!o) return null;
        o.mp_payment_id = String(pay.id); o.mp_status = pay.status;
        if (pay.status !== 'approved' || o.payment_status === 'pagado') return { number, status: pay.status, paid: o.payment_status === 'pagado', changed: false };
        if (pay.currency_id !== 'ARS' || Number(pay.transaction_amount) + 0.01 < o.total) {
          o.internal_notes = ((o.internal_notes || '') + `\n⚠️ Mercado Pago cobró ${pay.transaction_amount} ${pay.currency_id}, distinto del total. Revisar.`).trim();
          return { number, status: 'monto_distinto', paid: false, changed: false };
        }
        o.payment_status = 'pagado'; o.paid_at = now();
        return { number, status: 'approved', paid: true, changed: true };
      });
      if (res && res.changed) await notify(number, 'paid', origin);
      return res;
    }

    async function route(M, path, b, cookies, files, out, ip, origin, query, geo) {
      let m;
      // ---- Público ----
      if (M === 'POST' && path === '/api/t') { await track(b, ip, geo).catch(() => {}); return { ok: true }; }
      if (M === 'GET' && path === '/api/store') {
        const db = await load(), s = {};
        for (const k of ['store_name', 'intro_style', 'banners', 'instagram', 'email', 'about', 'about_image', 'meta_pixel_id', 'ga4_id']) s[k] = db.settings[k];
        const regions = {}; for (const r of enabledRegions(db.settings)) regions[r] = regionView(db.settings, r);
        return { settings: s, categories: clone(db.categories).sort((a, b) => a.position - b.position), regions };
      }
      if (M === 'GET' && path === '/api/products') {
        const db = await load();
        return db.products.filter(p => p.visible).sort((a, b) => (b.featured - a.featured) || (b.id - a.id)).map(p => publicProduct(db, p));
      }
      if (M === 'GET' && (m = path.match(/^\/api\/products\/([^/]+)$/))) {
        const db = await load();
        const p = db.products.find(p => p.slug === decodeURIComponent(m[1]) && p.visible);
        if (!p) throw new HttpError('Producto no encontrado', 404);
        return publicProduct(db, p);
      }
      if (M === 'POST' && path === '/api/giftcard/check') {
        const lim = await limited(ip, 'gift', 10, 15 * 60e3);
        const db = await load(); const region = b.region === 'ar' ? 'ar' : 'eu';
        const g = findGift(db, b.code);
        if (!g || g.region !== region) { await lim.hit(); throw new HttpError('No encontramos esa gift card. Revisa el código.'); }
        const st = giftState(db, g);
        if (st === 'pendiente') throw new HttpError('Esa gift card todavía no está activa (falta confirmar su pago).');
        if (st !== 'activa') throw new HttpError(st === 'usada' ? 'Esa gift card ya no tiene saldo.' : 'Esa gift card no es válida.');
        return { code: g.code, balance: g.balance, currency: g.currency };
      }
      if (M === 'POST' && path === '/api/orders') {
        const lim = await limited(ip, 'order', 8, 60 * 60e3); // máx. 8 pedidos por hora desde la misma conexión
        const db = await load();
        const region = b.region === 'ar' ? 'ar' : 'eu';
        if (!enabledRegions(db.settings).includes(region)) throw new HttpError('La tienda no vende en esta región por ahora.');
        const s = regionView(db.settings, region), pk = priceKey(region), sk = stockKey(region);
        const str = k => String(b[k] || '').trim().slice(0, 300);
        for (const k of ['customer_name', 'customer_email', 'customer_phone']) if (!str(k)) throw new HttpError('Completa nombre, email y teléfono.');
        if (!/^\S+@\S+\.\S+$/.test(str('customer_email'))) throw new HttpError('Revisa el email.');
        if (!b.accept_terms) throw new HttpError('Tienes que aceptar la política de privacidad y las condiciones de compra.');
        if (!Array.isArray(b.items) || !b.items.length) throw new HttpError('El carrito está vacío.');
        const items = [], newGifts = [], x2units = []; let subtotal = 0, physical = 0;
        const touched = [];
        for (const it of b.items.slice(0, 50)) {
          if (it.gift) { // gift card: monto de la lista, digital, sin stock
            const amount = r2(num(it.gift.amount) || 0);
            if (!s.gift_amounts.includes(amount)) throw new HttpError('El monto de la gift card ya no está disponible.');
            const code = giftCode(), gs = k => String(it.gift[k] || '').trim().slice(0, k === 'message' ? 300 : 120);
            items.push({ product_id: 0, gift: true, gift_code: code, name: 'Gift Card', variant: '', price: amount, qty: 1, image: '', gift_to: gs('to'), gift_email: gs('email'), gift_message: gs('message') });
            newGifts.push({ code, amount, to: gs('to'), email: gs('email'), message: gs('message') });
            subtotal = r2(subtotal + amount);
            continue;
          }
          const p = db.products.find(p => p.id === Number(it.product_id) && p.visible);
          const qty = Math.max(1, Math.min(20, parseInt(it.qty, 10) || 1));
          if (!p || !sellsIn(p, region)) throw new HttpError('Un producto del carrito ya no está disponible.');
          // Sin stock suficiente: si el producto se puede encargar, se teje a pedido (no descuenta stock)
          let mto = false; const mtoInfo = mtoOf(p, db.settings);
          // Características elegidas (todas obligatorias)
          const options = (p.options || []).map(o => {
            const v = String(((it.options || {})[o.name]) || '');
            if (!o.values.includes(v)) throw new HttpError(`Elige ${o.name.toLowerCase()} para ${p.name}.`);
            return { name: o.name, value: v };
          });
          // Medidas del asistente de talles. Con talle elegido quedan como dato; "a medida" se teje para ella.
          let measures = null, variant = String(it.variant || '');
          const custom = !!it.custom;
          if (custom && !p.custom_size) throw new HttpError(`${p.name} no se hace a medida.`);
          // Las medidas se piden después de pagar (página de gracias); si llegan acá, se guardan igual
          measures = parseMeasures(db, p, it.measures);
          if (custom) {
            const colorOk = (p.colors || []).filter(c => p.variants.some(v => v.color === c.name)).map(c => c.name);
            const color = String(it.color || '');
            if (colorOk.length && !colorOk.includes(color)) throw new HttpError('Elige un color para ' + p.name + '.');
            variant = [color, 'A medida'].filter(Boolean).join(' / ');
          }
          const holder = custom ? null : p.variants.length ? p.variants.find(v => v.name === it.variant) : p;
          if (!custom && p.variants.length && !holder) throw new HttpError('Elige color y talla para ' + p.name + '.');
          if (custom) mto = true;
          else if (holder[sk] != null && Number(holder[sk]) < qty) {
            if (!mtoInfo.on) throw new HttpError(`No queda stock suficiente de ${p.name}${p.variants.length ? ` (${holder.name})` : ''}.`);
            mto = true;
          } else if (holder[sk] != null) touched.push(() => { holder[sk] = Number(holder[sk]) - qty; });
          const pr = promoFor(db, p, region), price = promoPrice(Number(p[pk]), pr, region);
          if (pr && pr.type === '2x1') for (let k = 0; k < qty; k++) x2units.push({ id: pr.id, name: pr.name, price });
          items.push({ product_id: p.id, name: p.name, variant, price, qty, image: p.images[0] || '', ...(mto ? { made_to_order: true, mto_days: mtoInfo.days || db.settings.mto_days } : {}),
            ...(options.length ? { options } : {}), ...(measures ? { measures } : {}), ...(custom ? { custom: true } : {}),
            ...(pr ? { promo: pr.name, promo_type: pr.type, ...(pr.type === 'pct' ? { list_price: Number(p[pk]) } : {}) } : {}) });
          subtotal = r2(subtotal + price * qty); physical = r2(physical + price * qty);
        }
        // Solo gift cards: no hay nada que enviar
        const digital = items.every(i => i.gift);
        const shipping_method = digital ? 'digital' : b.shipping_method;
        if (!digital && !['envio', 'recogida'].includes(shipping_method)) throw new HttpError('Elige cómo quieres recibir tu pedido.');
        if (shipping_method === 'envio' && !(str('address') && str('city') && str('province') && str('zip'))) throw new HttpError('Completa la dirección de envío.');
        const promo_lines = twoForOne(x2units), promo_discount = r2(promo_lines.reduce((a, l) => a + l.amount, 0));
        physical = r2(physical - promo_discount);
        const free = num(s.free_shipping_from);
        const shipping = shipping_method === 'envio' ? (free && physical >= free ? 0 : r2(num(s.shipping_cost) || 0)) : 0;
        // El descuento por transferencia no se aplica a las gift cards
        const discount = b.payment_method === 'transferencia' ? r2(physical * (num(s.transfer_discount) || 0) / 100) : 0;
        let total = r2(subtotal - promo_discount - discount + shipping);
        // Pagar con una gift card (todo o una parte)
        let gift_applied = 0, gift_code = '', g = null;
        if (String(b.gift_code || '').trim()) {
          g = findGift(db, b.gift_code);
          if (!g || g.region !== region || giftState(db, g) !== 'activa') throw new HttpError('La gift card no es válida o ya no tiene saldo.');
          gift_code = g.code;
        }
        const full = r2(subtotal - promo_discount + shipping);
        let discount2 = discount;
        if (g && g.balance >= full) { discount2 = 0; gift_applied = full; } // la gift card cubre todo
        else if (g) gift_applied = r2(Math.min(g.balance, total));
        total = r2(Math.max(0, subtotal - promo_discount - discount2 + shipping - gift_applied));
        const coveredByGift = gift_applied > 0 && total === 0;
        const pays = s.payments;
        if (!coveredByGift) {
          if (!pays.includes(b.payment_method)) throw new HttpError('Elige un medio de pago.');
          if (b.payment_method === 'efectivo' && shipping_method !== 'recogida') throw new HttpError('El pago en efectivo es solo para recogida en persona.');
        }
        touched.forEach(f => f());
        if (g) g.balance = r2(g.balance - gift_applied);
        const o = {
          id: ++db.seq.order, number: db.seq.order, access: randomToken(), region, currency: s.currency,
          customer_name: str('customer_name'), customer_email: str('customer_email'), customer_phone: str('customer_phone'), customer_dni: str('customer_dni'),
          shipping_method, shipping_cost: shipping, address: digital ? '' : str('address'), city: digital ? '' : str('city'), province: digital ? '' : str('province'), zip: digital ? '' : str('zip'),
          marketing: !!b.marketing, sid: String(b.sid || '').slice(0, 40), source: String(b.source || '').slice(0, 40), ch: chOf(b.ch, String(b.source || '')), payment_method: coveredByGift ? 'giftcard' : b.payment_method, items, subtotal, promo_discount, promo_lines, discount: discount2, gift_code, gift_applied, total, notes: String(b.notes || '').slice(0, 1000),
          payment_status: coveredByGift ? 'pagado' : 'pendiente', shipping_status: 'sin_preparar', status: 'abierta', internal_notes: '', paypal_order_id: '', paypal_capture_id: '',
          created_at: now(), ...(coveredByGift ? { paid_at: now() } : {}),
        };
        for (const x of newGifts) db.giftcards.push({ code: x.code, region, currency: s.currency, amount: x.amount, balance: x.amount, order_number: o.number, to: x.to, email: x.email, message: x.message, manual: false, created_at: now() });
        db.orders.push(o);
        await save(db);
        // Los códigos de las gift cards no se muestran a quien compra: se envían cuando se confirma el pago
        const pubItems = items.map(i => { const c = { ...i }; delete c.gift_code; return c; });
        await lim.hit();
        await notify(o.number, 'created', origin);
        return { number: o.number, access: o.access, total, subtotal, promo_discount, promo_lines, shipping, discount: discount2, gift_applied, items: pubItems, currency: o.currency, payment: paymentInfo(db.settings, o), whatsapp: s.whatsapp, region, name: o.customer_name, email: o.customer_email, mailed: mailReady, paid: coveredByGift, digital };
      }
      // Medidas cargadas después de la compra: "¿Querés completar tus medidas para este pedido?"
      if (M === 'POST' && path === '/api/orders/view') {
        await limited(ip, 'oview', 30, 60 * 60e3);
        const db = await load(); const o = findOrderByAccess(db, b.number, b.access);
        return { number: o.number, access: o.access, name: o.customer_name, region: o.region, status: o.status,
          items: o.items.map(i => { const c = { ...i }; delete c.gift_code; const p = !i.gift && db.products.find(p => p.id === i.product_id); if (p) c.measure_fields = measureFields(db, p); return c; }) };
      }
      if (M === 'POST' && path === '/api/orders/measures') {
        await limited(ip, 'measures', 20, 60 * 60e3);
        const db = await load(); const o = findOrderByAccess(db, b.number, b.access);
        if (o.status === 'cancelada') throw new HttpError('Este pedido fue cancelado.');
        if (Date.now() - Date.parse(o.created_at || o.created || 0) > 60 * 86400e3) throw new HttpError('Para cambiar las medidas escribinos por WhatsApp.');
        const list = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
        let n = 0;
        for (const x of list) {
          const it = o.items[Number(x && x.index)];
          if (!it || it.gift) continue;
          const p = db.products.find(p => p.id === it.product_id);
          if (!p || !measureFields(db, p).length) continue;
          const m = parseMeasures(db, p, x.measures);
          if (m) { it.measures = m; n++; }
        }
        if (!n) throw new HttpError('Completá al menos tu altura y tu peso.');
        o.measures_at = now();
        await save(db);
        const s = db.settings;
        if (s.email) await sendMail(s.email, `Medidas para la venta #${o.number}`,
          `<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Medidas de ${escH(o.customer_name)} · venta #${o.number}</h2><p>${o.items.filter(i => i.measures).map(i => `${i.qty} × ${escH(i.name)}${i.variant ? ` (${escH(i.variant)})` : ''}<br>&nbsp;&nbsp;<b>${i.custom ? 'A MEDIDA' : 'MEDIDAS'}:</b> ${escH(measuresText(i.measures))}${i.measures.whatsapp ? ' <b>(las manda por WhatsApp)</b>' : ''}${i.measures.note ? ` · “${escH(i.measures.note)}”` : ''}`).join('<br>')}</p>${origin ? `<p><a href="${escH(origin)}/admin/#/ventas/${o.id}">Ver en el panel</a></p>` : ''}</div>`, o.customer_email);
        return { ok: true, items: o.items.map(i => { const c = { ...i }; delete c.gift_code; return c; }) };
      }
      if (M === 'POST' && path === '/api/paypal/create') {
        if (!ppReady) throw new HttpError('PayPal no está configurado todavía.', 503);
        const db = await load(); const o = findOrderByAccess(db, b.number, b.access);
        if (o.region === 'ar') throw new HttpError('PayPal es solo para pedidos de Europa.');
        if (o.payment_status === 'pagado') throw new HttpError('Este pedido ya está pagado.');
        if (o.status === 'cancelada') throw new HttpError('Este pedido fue cancelado.');
        const r = await ppCall('/v2/checkout/orders', {
          intent: 'CAPTURE',
          purchase_units: [{ reference_id: String(o.number), custom_id: String(o.number), description: `Juana Love · Pedido #${o.number}`, amount: { currency_code: o.currency, value: o.total.toFixed(2) } }],
          application_context: { brand_name: db.settings.store_name, shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' },
        });
        if (!r.ok) throw new HttpError('PayPal rechazó el pedido. Prueba otra vez.', 502);
        await mutate(d => { d.orders.find(x => x.number === o.number).paypal_order_id = r.data.id; });
        return { id: r.data.id };
      }
      if (M === 'POST' && path === '/api/paypal/capture') {
        if (!ppReady) throw new HttpError('PayPal no está configurado todavía.', 503);
        const db = await load(); const o = findOrderByAccess(db, b.number, b.access);
        if (o.payment_status === 'pagado') return { ok: true };
        if (!o.paypal_order_id || o.paypal_order_id !== b.paypal_order_id) throw new HttpError('El pago no corresponde a este pedido.');
        const r = await ppCall(`/v2/checkout/orders/${encodeURIComponent(o.paypal_order_id)}/capture`);
        const cap = r.data && r.data.purchase_units && r.data.purchase_units[0] && r.data.purchase_units[0].payments && r.data.purchase_units[0].payments.captures && r.data.purchase_units[0].payments.captures[0];
        if (!r.ok || r.data.status !== 'COMPLETED' || !cap) throw new HttpError('PayPal no confirmó el pago. Si se te cobró, escríbenos.', 402);
        if (cap.amount.currency_code !== o.currency || Math.abs(Number(cap.amount.value) - o.total) > 0.009) {
          await mutate(d => { const x = d.orders.find(x => x.number === o.number); x.paypal_capture_id = cap.id; x.internal_notes = ((x.internal_notes || '') + `\n⚠️ PayPal cobró ${cap.amount.value} ${cap.amount.currency_code}, distinto del total. Revisar.`).trim(); });
          throw new HttpError('El importe cobrado no coincide. Te contactaremos.', 409);
        }
        await mutate(d => { const x = d.orders.find(x => x.number === o.number); x.payment_status = 'pagado'; x.paypal_capture_id = cap.id; x.paid_at = now(); });
        await notify(o.number, 'paid', origin);
        return { ok: true };
      }
      if (M === 'POST' && path === '/api/mp/create') {
        if (!mpReady) throw new HttpError('Mercado Pago no está conectado todavía.', 503);
        const db = await load(); const o = findOrderByAccess(db, b.number, b.access);
        if (o.region !== 'ar') throw new HttpError('Mercado Pago es solo para pedidos de Argentina.');
        if (o.payment_status === 'pagado') throw new HttpError('Este pedido ya está pagado.');
        if (o.status === 'cancelada') throw new HttpError('Este pedido fue cancelado.');
        if (!/^https:\/\//.test(origin) && !/^http:\/\/localhost/.test(origin)) throw new HttpError('Falta la dirección de la tienda.', 500);
        const back = `${origin}/?mp=${o.number}`;
        const r = await mpFetch('/checkout/preferences', { method: 'POST', body: JSON.stringify({
          items: [{ id: String(o.number), title: `Juana Love Macramé · Pedido #${o.number}`, quantity: 1, currency_id: 'ARS', unit_price: o.total }],
          payer: { name: o.customer_name, email: o.customer_email },
          external_reference: String(o.number),
          back_urls: { success: back, pending: back, failure: back }, auto_return: 'approved',
          notification_url: `${origin}/api/mp/webhook`, statement_descriptor: 'JUANALOVE',
        }) });
        if (!r.ok || !r.data.init_point) throw new HttpError('Mercado Pago no respondió. Probá de nuevo en un momento.', 502);
        await mutate(d => { const x = d.orders.find(x => x.number === o.number); x.mp_preference_id = r.data.id; });
        return { url: r.data.init_point };
      }
      // Vuelta desde Mercado Pago: se verifica el pago consultándolo a Mercado Pago
      if (M === 'POST' && path === '/api/mp/check') {
        if (!mpReady) throw new HttpError('Mercado Pago no está conectado.', 503);
        const lim = await limited(ip, 'mpcheck', 30, 15 * 60e3); await lim.hit();
        const res = await mpApply(b.payment_id, origin);
        if (!res || (b.number && res.number !== Number(b.number))) return { paid: false, status: res ? res.status : 'desconocido' };
        return { number: res.number, paid: !!res.paid, status: res.status };
      }
      // Aviso automático de Mercado Pago (webhook)
      if (path === '/api/mp/webhook') {
        if (!mpReady) return { ok: true };
        const type = b.type || b.topic || query.type || query.topic;
        const id = (b.data && b.data.id) || query['data.id'] || query.id;
        if (type === 'payment' && id) await mpApply(id, origin);
        return { ok: true };
      }
      if (demo && M === 'POST' && path === '/api/demo/paypal-paid') {
        const db = await load(); const o = findOrderByAccess(db, b.number, b.access);
        o.payment_status = 'pagado'; o.paypal_capture_id = 'DEMO-' + o.number; o.paid_at = now(); await save(db);
        return { ok: true };
      }

      // ---- Admin ----
      if (M === 'POST' && path === '/api/admin/login') {
        const lim = await limited(ip, 'login', 5, 15 * 60e3, 60); // 5 fallos por IP cada 15 min; 60 en total por hora de cualquier IP
        if (!adminPassword || !safeEqual(b.password || '', adminPassword)) { await lim.hit(); throw new HttpError('Contraseña incorrecta', 401); }
        const db = await load(); const token = randomToken();
        const cutoff = Date.now() - 30 * 864e5;
        db.sessions = (db.sessions || []).filter(x => Date.parse(x.created) > cutoff).slice(-20);
        db.sessions.push({ token, created: now(), pw: await pwPrint() }); await save(db);
        out.cookies.push({ name: 'jl_admin', value: token, maxAge: 30 * 86400 });
        return { ok: true };
      }
      if (M === 'POST' && path === '/api/admin/logout') {
        const db = await load(); db.sessions = (db.sessions || []).filter(x => x.token !== cookies.jl_admin); await save(db);
        out.cookies.push({ name: 'jl_admin', value: '', maxAge: 0 });
        return { ok: true };
      }
      if (!path.startsWith('/api/admin/')) throw new HttpError('No encontrado', 404);
      const db = await load();
      const cutoff = Date.now() - 30 * 864e5;
      const pw = await pwPrint();
      if (!cookies.jl_admin || !(db.sessions || []).some(x => safeEqual(x.token, cookies.jl_admin) && Date.parse(x.created) > cutoff && x.pw === pw)) throw new HttpError('No autorizado', 401);
      const s = db.settings;

      if (M === 'GET' && path === '/api/admin/me') return { ok: true, regions: enabledRegions(s) };
      if (M === 'GET' && path === '/api/admin/dashboard') {
        const paid = db.orders.filter(o => o.payment_status === 'pagado' && o.status !== 'cancelada');
        const sum = l => ({ v: r2(l.reduce((a, o) => a + o.total, 0)), c: l.length });
        const regions = {};
        for (const r of enabledRegions(s)) {
          const tz = REGIONS[r].timezone, mine = paid.filter(o => (o.region || 'eu') === r);
          const today = dayIn(now(), tz), month = today.slice(0, 7);
          const days = [...Array(7)].map((_, i) => dayIn(new Date(Date.now() - (6 - i) * 864e5).toISOString(), tz));
          regions[r] = {
            currency: REGIONS[r].currency, locale: REGIONS[r].locale,
            sales_today: sum(mine.filter(o => dayIn(o.created_at, tz) === today)),
            sales_month: sum(mine.filter(o => dayIn(o.created_at, tz).startsWith(month))),
            last7: days.map(d => ({ d, ...sum(mine.filter(o => dayIn(o.created_at, tz) === d)) })),
            pending_payment: db.orders.filter(o => (o.region || 'eu') === r && o.payment_status === 'pendiente' && o.status === 'abierta').length,
            to_ship: mine.filter(o => o.status === 'abierta' && o.shipping_method !== 'digital' && !['enviado', 'entregado'].includes(o.shipping_status)).length,
          };
        }
        const low = [];
        for (const p of db.products) if (!mtoOf(p, s).on) for (const r of enabledRegions(s)) if (sellsIn(p, r) && totalStock(p, r) <= 2) low.push({ id: p.id, name: p.name, region: r, stock: totalStock(p, r), image: p.images[0] });
        return {
          regions,
          pending_payment: db.orders.filter(o => o.payment_status === 'pendiente' && o.status === 'abierta').length,
          to_ship: paid.filter(o => o.status === 'abierta' && !['enviado', 'entregado'].includes(o.shipping_status)).length,
          recent: clone(db.orders).reverse().slice(0, 6).map(o => { delete o.access; return o; }),
          low_stock: low,
        };
      }
      // Promociones
      // Tablas de talles
      if (M === 'GET' && path === '/api/admin/sizecharts') return db.sizecharts.map(c => ({ ...clone(c), count: db.products.filter(p => p.size_chart_id === c.id).length }));
      if (M === 'POST' && path === '/api/admin/sizecharts') { const c = { id: ++db.seq.sizechart, ...chartFields(b) }; db.sizecharts.push(c); await save(db); return { id: c.id }; }
      if ((m = path.match(/^\/api\/admin\/sizecharts\/(\d+)$/))) {
        const c = db.sizecharts.find(x => x.id === Number(m[1])); if (!c) throw new HttpError('No encontrada', 404);
        if (M === 'GET') return clone(c);
        if (M === 'PUT') { Object.assign(c, chartFields(b)); await save(db); return { id: c.id }; }
        if (M === 'DELETE') { db.sizecharts = db.sizecharts.filter(x => x.id !== c.id); db.products.forEach(p => { if (p.size_chart_id === c.id) p.size_chart_id = null; }); await save(db); return { ok: true }; }
      }
      // Estadísticas
      if (M === 'GET' && path === '/api/admin/stats') {
        const n = [7, 30, 90].includes(Number(query.days)) ? Number(query.days) : 30;
        const dates = Array.from({ length: n }, (_, i) => statDay(Date.now() - (n - 1 - i) * 864e5));
        const daily = await Promise.all(dates.map(d => storage.getJSON('stats-' + d).catch(() => null)));
        const T = { pv: 0, sessions: 0, engaged: 0, time: 0, add: 0, checkout: 0, returning: 0, consent_yes: 0, consent_no: 0 }, maps = {};
        daily.forEach(d => { if (!d) return; for (const k in T) T[k] += d[k] || 0; for (const k of ['src', 'country', 'city', 'dev', 'pages', 'region', 'adds', 'ch_sess', 'ch_add', 'ch_checkout']) { maps[k] = maps[k] || {}; for (const [x, v] of Object.entries(d[k] || {})) maps[k][x] = (maps[k][x] || 0) + v; } });
        const from = dates[0], ords = db.orders.filter(o => o.status !== 'cancelada' && statDay(Date.parse(o.created_at)) >= from);
        const revenue = {}, bySrc = {};
        ords.forEach(o => { if (o.payment_status === 'pagado') revenue[o.currency] = r2((revenue[o.currency] || 0) + o.total); bump(bySrc, o.source || 'Sin dato'); });
        const top = (o, k = 10) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, k);
        const pname = slug => { const p = db.products.find(p => p.slug === slug); return p ? p.name : slug; };
        const prodViews = top(Object.fromEntries(Object.entries(maps.pages || {}).filter(([k]) => k.startsWith('/producto/')).map(([k, v]) => [pname(decodeURIComponent(k.slice(10))), v])), 10);
        const prodAdds = top(Object.fromEntries(Object.entries(maps.adds || {}).map(([k, v]) => [(db.products.find(p => p.id === Number(k)) || {}).name || 'Producto ' + k, v])), 10);
        return {
          days: n, totals: { ...T, orders: ords.length, paid: ords.filter(o => o.payment_status === 'pagado').length, revenue },
          series: dates.map((d, i) => ({ date: d, sessions: (daily[i] || {}).sessions || 0, orders: ords.filter(o => statDay(Date.parse(o.created_at)) === d).length })),
          src: top(maps.src, 12), country: top(maps.country), city: top(maps.city), dev: top(maps.dev), region: top(maps.region),
          pages: top(Object.fromEntries(Object.entries(maps.pages || {}).filter(([k]) => !k.startsWith('/producto/')))), prod_views: prodViews, prod_adds: prodAdds, sales_by_source: top(bySrc),
          pixel: !!db.settings.meta_pixel_id, ga4: !!db.settings.ga4_id,
          channels: Object.fromEntries(CHANNELS.map(c => {
            const os = ords.filter(o => chOf(o.ch, o.source) === c), pd = os.filter(o => o.payment_status === 'pagado'), rev = {};
            pd.forEach(o => { rev[o.currency] = r2((rev[o.currency] || 0) + o.total); });
            return [c, { sessions: (maps.ch_sess || {})[c] || 0, add: (maps.ch_add || {})[c] || 0, checkout: (maps.ch_checkout || {})[c] || 0, orders: os.length, paid: pd.length, revenue: rev }];
          })),
          ch_series: dates.map((dt, i) => { const cs = (daily[i] || {}).ch_sess || {}; return { date: dt, meta: (cs.meta_ads || 0) + (cs.meta_org || 0), google: (cs.google_ads || 0) + (cs.google_org || 0) }; }),
        };
      }
      if (M === 'GET' && path === '/api/admin/promos') return clone(db.promos).sort((a, b) => b.id - a.id);
      if (M === 'POST' && path === '/api/admin/promos') { const pr = { id: ++db.seq.promo, ...promoFields(db, b), created_at: now() }; db.promos.push(pr); await save(db); return { id: pr.id }; }
      if ((m = path.match(/^\/api\/admin\/promos\/(\d+)$/))) {
        const pr = db.promos.find(x => x.id === Number(m[1])); if (!pr) throw new HttpError('No encontrada', 404);
        if (M === 'GET') return clone(pr);
        if (M === 'PUT') { Object.assign(pr, promoFields(db, b)); await save(db); return { ok: true }; }
        if (M === 'PATCH') { if ('active' in b) pr.active = !!b.active; await save(db); return { ok: true }; }
        if (M === 'DELETE') { db.promos = db.promos.filter(x => x.id !== pr.id); await save(db); return { ok: true }; }
      }
      // Productos
      if (M === 'GET' && path === '/api/admin/products') {
        return clone(db.products).sort((a, b) => b.id - a.id).map(p => { const c = catOf(db, p); const t = totalStock(p, 'eu'), ta = totalStock(p, 'ar'); return { ...p, category_name: c ? c.name : null, total_stock: t === Infinity ? null : t, total_stock_ar: ta === Infinity ? null : ta }; });
      }
      if (M === 'POST' && path === '/api/admin/products') {
        const p = { id: ++db.seq.product, ...productFields(db, b), created_at: now() };
        db.products.push(p); setProductPromos(db, p.id, b.promo_ids); await save(db); return { id: p.id };
      }
      if ((m = path.match(/^\/api\/admin\/products\/(\d+)$/))) {
        const i = db.products.findIndex(p => p.id === Number(m[1]));
        if (i < 0) throw new HttpError('No encontrado', 404);
        if (M === 'GET') return clone(db.products[i]);
        if (M === 'PUT') { Object.assign(db.products[i], productFields(db, { ...b, slug: b.slug || db.products[i].slug }, db.products[i].id)); setProductPromos(db, db.products[i].id, b.promo_ids); await save(db); return { id: db.products[i].id }; }
        if (M === 'PATCH') { if ('visible' in b) db.products[i].visible = !!b.visible; if ('featured' in b) db.products[i].featured = !!b.featured; await save(db); return { ok: true }; }
        if (M === 'DELETE') { const id = db.products[i].id; db.products.splice(i, 1); db.promos.forEach(pr => { pr.product_ids = pr.product_ids.filter(x => x !== id); }); await save(db); return { ok: true }; }
      }
      if (M === 'POST' && path === '/api/admin/upload') {
        const urls = [];
        for (const f of files.slice(0, 10)) {
          if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) continue;
          if (f.data.byteLength > 8 * 1024 * 1024) throw new HttpError('La foto es demasiado pesada (máx. 8 MB).');
          const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[f.type];
          const key = `${Date.now()}-${randomToken().slice(0, 8)}.${ext}`;
          urls.push(await storage.putFile(key, f.data, f.type));
        }
        if (!urls.length) throw new HttpError('Formato de imagen no soportado (usa JPG, PNG o WEBP).');
        return { urls };
      }
      // Categorías
      if (M === 'GET' && path === '/api/admin/categories') return db.categories.slice().sort((a, b) => a.position - b.position).map(c => ({ ...c, count: db.products.filter(p => p.category_id == c.id).length }));
      if (M === 'POST' && path === '/api/admin/categories') {
        const name = String(b.name || '').trim().slice(0, 80); if (!name) throw new HttpError('Falta el nombre');
        db.categories.push({ id: ++db.seq.category, name, slug: uniqueSlug(db.categories, name), position: db.categories.length, parent_id: parentOf(db, b.parent_id, 0) }); await save(db); return { ok: true };
      }
      if ((m = path.match(/^\/api\/admin\/categories\/(\d+)$/))) {
        const id = Number(m[1]); const c = db.categories.find(c => c.id === id);
        if (!c) throw new HttpError('No encontrada', 404);
        if (M === 'PUT') {
          const name = String(b.name || '').trim().slice(0, 80); if (!name) throw new HttpError('Falta el nombre'); c.name = name; c.slug = uniqueSlug(db.categories, name, id);
          if ('parent_id' in b) { const pid = parentOf(db, b.parent_id, id); if (pid && db.categories.some(x => x.parent_id === id)) throw new HttpError('Esta categoría tiene subcategorías: no puede ir dentro de otra.'); c.parent_id = pid; }
          if ('position' in b) c.position = Number(b.position) || 0;
        }
        if (M === 'DELETE') { db.products.forEach(p => { if (p.category_id == id) p.category_id = null; }); db.categories.forEach(x => { if (x.parent_id === id) x.parent_id = null; }); db.categories = db.categories.filter(c => c.id !== id); }
        await save(db); return { ok: true };
      }
      // Gift cards
      if (M === 'GET' && path === '/api/admin/giftcards') return clone(db.giftcards).reverse().map(g => ({ ...g, state: giftState(db, g) }));
      if (M === 'POST' && path === '/api/admin/giftcards') {
        const region = b.region === 'ar' ? 'ar' : 'eu', amount = r2(num(b.amount) || 0);
        if (!(amount > 0)) throw new HttpError('Pon un monto.');
        const g = { code: giftCode(), region, currency: REGIONS[region].currency, amount, balance: amount, order_number: null, to: String(b.to || '').trim().slice(0, 120), email: '', message: String(b.message || '').trim().slice(0, 300), manual: true, created_at: now() };
        db.giftcards.push(g); await save(db); return { ...g, state: giftState(db, g) };
      }
      if ((m = path.match(/^\/api\/admin\/giftcards\/([A-Za-z0-9-]+)$/))) {
        const g = findGift(db, m[1]); if (!g) throw new HttpError('No encontrada', 404);
        if (M === 'PATCH' && 'balance' in b) { g.balance = Math.max(0, r2(num(b.balance) || 0)); }
        if (M === 'DELETE') db.giftcards = db.giftcards.filter(x => x !== g);
        await save(db); return { ok: true };
      }
      // Ventas
      if (M === 'GET' && path === '/api/admin/orders') return clone(db.orders).reverse().map(o => { delete o.access; return o; });
      if ((m = path.match(/^\/api\/admin\/orders\/(\d+)$/))) {
        const o = db.orders.find(o => o.id === Number(m[1]));
        if (!o) throw new HttpError('No encontrada', 404);
        if (M === 'PATCH') {
          const allowed = { payment_status: ['pendiente', 'pagado', 'reembolsado'], shipping_status: ['sin_preparar', 'preparado', 'enviado', 'entregado'], status: ['abierta', 'archivada', 'cancelada'] };
          if (b.status === 'cancelada' && o.status !== 'cancelada') restock(db, o);
          const wasPaid = o.payment_status === 'pagado', wasShipped = o.shipping_status === 'enviado';
          for (const [k, vals] of Object.entries(allowed)) if (k in b && vals.includes(b[k])) o[k] = b[k];
          if (!wasPaid && o.payment_status === 'pagado') o.paid_at = now();
          if ('internal_notes' in b) o.internal_notes = String(b.internal_notes).slice(0, 3000);
          await save(db);
          if (o.status !== 'cancelada') {
            if (!wasPaid && o.payment_status === 'pagado') await notify(o.number, 'paid', origin);
            if (!wasShipped && o.shipping_status === 'enviado') await notify(o.number, 'shipped', origin);
          }
        }
        const r = clone(o); delete r.access; return r;
      }
      // Clientes
      if (M === 'GET' && path === '/api/admin/customers') {
        const g = {};
        for (const o of db.orders) {
          const k = o.customer_email.toLowerCase();
          const c = g[k] = g[k] || { email: o.customer_email, orders: 0, spent: {} };
          Object.assign(c, { name: o.customer_name, phone: o.customer_phone, city: o.city, province: o.province, region: o.region || 'eu', last_order: o.created_at });
          if (o.marketing) { c.marketing = true; c.marketing_at = o.created_at; } // aceptó recibir promos en alguna compra
          c.orders++; if (o.payment_status === 'pagado' && o.status !== 'cancelada') c.spent[o.currency] = r2((c.spent[o.currency] || 0) + o.total);
        }
        const out = new Set(db.optouts.map(e => e.toLowerCase()));
        return Object.values(g).map(c => ({ ...c, marketing: !!c.marketing && !out.has(c.email.toLowerCase()), opted_out: out.has(c.email.toLowerCase()) })).sort((a, b) => b.last_order.localeCompare(a.last_order));
      }
      // Dar de baja (o volver a dar de alta) a alguien de las promos
      if (M === 'POST' && path === '/api/admin/customers/optout') {
        const email = String(b.email || '').trim().toLowerCase(); if (!email) throw new HttpError('Falta el email');
        db.optouts = db.optouts.filter(e => e.toLowerCase() !== email); if (b.out !== false) db.optouts.push(email);
        await save(db); return { ok: true };
      }
      // Copia de seguridad: descargar todo y restaurarlo (por ejemplo, al mudar la tienda)
      if (M === 'GET' && path === '/api/admin/backup') { const c = clone(db); delete c.sessions; return { app: 'juanalove', exported_at: now(), db: c }; }
      if (M === 'POST' && path === '/api/admin/restore') {
        const n = b && b.db;
        if (!b || b.app !== 'juanalove' || !n || !Array.isArray(n.products) || !Array.isArray(n.orders) || !Array.isArray(n.categories) || !n.seq || typeof n.settings !== 'object') throw new HttpError('El archivo no es una copia de seguridad de la tienda.');
        for (const k of ['version', 'seq', 'categories', 'products', 'orders', 'settings']) db[k] = clone(n[k]);
        db.giftcards = Array.isArray(n.giftcards) ? clone(n.giftcards) : [];
        db.promos = Array.isArray(n.promos) ? clone(n.promos) : [];
        db.optouts = Array.isArray(n.optouts) ? clone(n.optouts) : [];
        if (Array.isArray(n.sizecharts)) db.sizecharts = clone(n.sizecharts);
        db.settings = { ...DEFAULT_SETTINGS, ...db.settings };
        await save(db);
        return { ok: true, products: db.products.length, orders: db.orders.length };
      }
      // Configuración
      if (path === '/api/admin/settings') {
        if (M === 'PUT') {
          for (const k of SETTING_KEYS) if (k in b) s[k] = String(b[k]).slice(0, 20000);
          s.meta_pixel_id = (String(s.meta_pixel_id || '').match(/\d{6,20}/) || [''])[0]; // solo el número del píxel
          s.ga4_id = (String(s.ga4_id || '').toUpperCase().match(/G-[A-Z0-9]{4,15}/) || [''])[0];
          { const u = String(s.looker_url || '').trim().match(/^https:\/\/lookerstudio\.google\.com\/(?:u\/\d+\/)?(?:embed\/)?reporting\/([\w-]{10,80})(\/page\/[\w-]{1,60})?/);
            s.looker_url = u ? `https://lookerstudio.google.com/embed/reporting/${u[1]}${u[2] || ''}` : ''; }
          await save(db);
        }
        return { ...s, paypal_configured: ppReady, paypal_env: paypal.env || 'sandbox', mail_configured: mailReady, mp_configured: mpReady, demo };
      }
      throw new HttpError('No encontrado', 404);
    }

    return { handle };
  }

  return { createApi, DEFAULT_SETTINGS, REGIONS, HttpError };
});
