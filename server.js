// Juana Love Macramé — tienda + panel de administración
// Ejecutar: npm start  (http://localhost:3000 tienda, /admin panel)
process.removeAllListeners('warning');
const express = require('express');
const multer = require('multer');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'juana2026';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'tienda.db'));
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  position INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  price REAL NOT NULL DEFAULT 0,
  compare_price REAL,
  category_id INTEGER,
  images TEXT DEFAULT '[]',
  variants TEXT DEFAULT '[]',
  stock INTEGER,
  sku TEXT DEFAULT '',
  visible INTEGER DEFAULT 1,
  featured INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number INTEGER UNIQUE,
  customer_name TEXT, customer_email TEXT, customer_phone TEXT, customer_dni TEXT,
  shipping_method TEXT, shipping_cost REAL DEFAULT 0,
  address TEXT, city TEXT, province TEXT, zip TEXT,
  payment_method TEXT,
  items TEXT NOT NULL,
  subtotal REAL, total REAL,
  notes TEXT DEFAULT '',
  payment_status TEXT DEFAULT 'pendiente',
  shipping_status TEXT DEFAULT 'sin_empaquetar',
  status TEXT DEFAULT 'abierta',
  internal_notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created_at TEXT DEFAULT (datetime('now')));
`);

const DEFAULT_SETTINGS = {
  store_name: 'Juana Love Macramé',
  announcement: 'Envíos a todo el país · 3 cuotas sin interés',
  hero_title: 'Tejido a mano. Hecho para vos.',
  hero_subtitle: 'Prendas de macramé en colores tierra, anudadas una por una.',
  whatsapp: '5491100000000',
  instagram: 'juanalove.macrame',
  email: 'hola@juanalove.com',
  transfer_alias: 'JUANA.LOVE.MACRAME',
  transfer_cbu: '0000000000000000000000',
  transfer_holder: 'Juana Love',
  transfer_discount: '10',
  mp_link: '',
  shipping_cost: '6500',
  free_shipping_from: '120000',
  pickup_address: 'Retiro a coordinar por WhatsApp',
  intro_style: 'tejido',
  intro_line1: 'Juana Love®',
  intro_line2: 'Hecho a mano. Argentina.',
  intro_line3: 'Colección 2026',
  banners: JSON.stringify([
    { image: '/img/hero-1.webp', l1: 'Juana Love', l2: 'Macramé', l3: 'Colección 2026' },
    { image: '/img/hero-2.webp', l1: 'Hecho a mano', l2: 'Vestido Marea', l3: 'Verano' },
    { image: '/img/hero-3.webp', l1: 'Tejido nudo a nudo', l2: 'Línea Noche', l3: 'Nuevos ingresos' },
  ]),
  about: 'Juana Love nace del amor por lo hecho a mano. Cada pieza se anuda una por una con hilos de algodón, en una paleta inspirada en la tierra, la arena y el mar.',
};
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(k, v);
}

// Migración: el 3er banner pasó de la foto del Top Cacao a la de la línea negra
{
  const r = db.prepare("SELECT value FROM settings WHERE key = 'banners'").get();
  if (r && r.value.includes('/img/seed-1.webp')) {
    const b = JSON.parse(r.value).map(x => x.image === '/img/seed-1.webp' ? { image: '/img/hero-3.webp', l1: 'Tejido nudo a nudo', l2: 'Línea Noche', l3: 'Nuevos ingresos' } : x);
    db.prepare("UPDATE settings SET value = ? WHERE key = 'banners'").run(JSON.stringify(b));
  }
}

function getSettings() {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}

function slugify(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'producto';
}
function uniqueSlug(table, base, id) {
  let slug = slugify(base), i = 2;
  while (db.prepare(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`).get(slug, id || 0)) slug = `${slugify(base)}-${i++}`;
  return slug;
}

// ---- Datos de ejemplo (solo la primera vez) ----
if (!db.prepare('SELECT COUNT(*) c FROM categories').get().c) {
  const cats = [['Vestidos', 'vestidos'], ['Tops', 'tops'], ['Redes y salidas de playa', 'redes'], ['Accesorios', 'accesorios']];
  cats.forEach(([n, s], i) => db.prepare('INSERT INTO categories (name, slug, position) VALUES (?,?,?)').run(n, s, i));
  const cat = s => db.prepare('SELECT id FROM categories WHERE slug=?').get(s).id;
  const ins = db.prepare(`INSERT INTO products (name, slug, description, price, compare_price, category_id, images, variants, stock, sku, featured) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const sizes = (a, b, c) => JSON.stringify([{ name: 'S', stock: a }, { name: 'M', stock: b }, { name: 'L', stock: c }]);
  ins.run('Vestido Duna', 'vestido-duna', 'Vestido largo de red anudada a mano en hilo de algodón color arena. Flecos largos que se mueven al caminar. Usalo sobre un conjunto negro o una bikini.\n\n• 100% algodón\n• Talle único ajustable\n• Lavar a mano en agua fría', 89000, null, cat('vestidos'), JSON.stringify(['/img/seed-2.webp']), JSON.stringify([{ name: 'Único', stock: 4 }]), null, 'JL-001', 1);
  ins.run('Top Cacao con flecos', 'top-cacao', 'Top de macramé color cacao con nudos en rombo y flecos asimétricos. Ideal sobre pantalón palazzo o pollera.\n\n• Hilo de algodón peinado\n• Tejido a mano\n• Lavar a mano', 64000, 72000, cat('tops'), JSON.stringify(['/img/seed-1.webp']), sizes(2, 3, 1), null, 'JL-002', 1);
  ins.run('Red Médano', 'red-medano', 'Pieza de red camel para usar sobre blazer, short o bikini. El básico más versátil de la colección.\n\n• 100% algodón\n• Talle único\n• Lavar a mano', 52000, null, cat('redes'), JSON.stringify(['/img/seed-3.webp']), JSON.stringify([{ name: 'Único', stock: 6 }]), null, 'JL-003', 1);
}

// ---- App ----
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public')));

const parseProduct = p => p && ({
  ...p,
  images: JSON.parse(p.images || '[]'),
  variants: JSON.parse(p.variants || '[]'),
  visible: !!p.visible, featured: !!p.featured,
});
function totalStock(p) {
  if (p.variants && p.variants.length) return p.variants.reduce((a, v) => a + (v.stock == null || v.stock === '' ? Infinity : Number(v.stock)), 0);
  return p.stock == null ? Infinity : p.stock;
}

// ---- API pública ----
app.get('/api/store', (req, res) => {
  const s = getSettings();
  delete s.transfer_cbu; // se muestra solo al confirmar la compra
  res.json({ settings: s, categories: db.prepare('SELECT * FROM categories ORDER BY position, name').all() });
});

app.get('/api/products', (req, res) => {
  const rows = db.prepare(`SELECT p.*, c.slug AS category_slug, c.name AS category_name FROM products p
    LEFT JOIN categories c ON c.id = p.category_id WHERE p.visible = 1 ORDER BY p.featured DESC, p.id DESC`).all();
  res.json(rows.map(parseProduct).map(p => ({ ...p, available: totalStock(p) > 0 })));
});

app.get('/api/products/:slug', (req, res) => {
  const p = parseProduct(db.prepare(`SELECT p.*, c.slug AS category_slug, c.name AS category_name FROM products p
    LEFT JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.visible = 1`).get(req.params.slug));
  if (!p) return res.status(404).json({ error: 'Producto no encontrado' });
  res.json({ ...p, available: totalStock(p) > 0 });
});

app.post('/api/orders', (req, res) => {
  const b = req.body || {};
  const s = getSettings();
  const required = ['customer_name', 'customer_email', 'customer_phone', 'shipping_method', 'payment_method'];
  for (const k of required) if (!String(b[k] || '').trim()) return res.status(400).json({ error: 'Completá todos los datos obligatorios.' });
  if (b.shipping_method === 'envio' && !(b.address && b.city && b.province && b.zip)) return res.status(400).json({ error: 'Completá la dirección de envío.' });
  if (!Array.isArray(b.items) || !b.items.length) return res.status(400).json({ error: 'El carrito está vacío.' });

  try {
    db.exec('BEGIN');
    const items = [];
    let subtotal = 0;
    for (const it of b.items) {
      const p = parseProduct(db.prepare('SELECT * FROM products WHERE id = ? AND visible = 1').get(Number(it.product_id)));
      const qty = Math.max(1, Math.min(20, parseInt(it.qty, 10) || 1));
      if (!p) throw new Error('Un producto del carrito ya no está disponible.');
      if (p.variants.length) {
        const v = p.variants.find(v => v.name === it.variant);
        if (!v) throw new Error(`Elegí un talle para ${p.name}.`);
        if (v.stock != null && v.stock !== '' && Number(v.stock) < qty) throw new Error(`No hay stock suficiente de ${p.name} (${v.name}).`);
        if (v.stock != null && v.stock !== '') v.stock = Number(v.stock) - qty;
        db.prepare('UPDATE products SET variants = ? WHERE id = ?').run(JSON.stringify(p.variants), p.id);
      } else if (p.stock != null) {
        if (p.stock < qty) throw new Error(`No hay stock suficiente de ${p.name}.`);
        db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(qty, p.id);
      }
      items.push({ product_id: p.id, name: p.name, variant: it.variant || '', price: p.price, qty, image: p.images[0] || '' });
      subtotal += p.price * qty;
    }
    let shipping = 0;
    if (b.shipping_method === 'envio') shipping = subtotal >= Number(s.free_shipping_from || Infinity) ? 0 : Number(s.shipping_cost || 0);
    let discount = 0;
    if (b.payment_method === 'transferencia') discount = Math.round(subtotal * Number(s.transfer_discount || 0) / 100);
    const total = subtotal - discount + shipping;
    const number = (db.prepare('SELECT MAX(number) n FROM orders').get().n || 1000) + 1;
    const clean = k => String(b[k] || '').trim().slice(0, 300);
    db.prepare(`INSERT INTO orders (number, customer_name, customer_email, customer_phone, customer_dni, shipping_method, shipping_cost,
      address, city, province, zip, payment_method, items, subtotal, total, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(number, clean('customer_name'), clean('customer_email'), clean('customer_phone'), clean('customer_dni'), b.shipping_method, shipping,
        clean('address'), clean('city'), clean('province'), clean('zip'), b.payment_method, JSON.stringify(items), subtotal, total, clean('notes'));
    db.exec('COMMIT');
    res.json({
      number, total, subtotal, shipping, discount, items,
      payment: { method: b.payment_method, alias: s.transfer_alias, cbu: s.transfer_cbu, holder: s.transfer_holder, mp_link: s.mp_link },
      whatsapp: s.whatsapp,
    });
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    res.status(400).json({ error: e.message });
  }
});

// ---- Admin ----
app.post('/api/admin/login', (req, res) => {
  const pass = String((req.body || {}).password || '');
  const a = Buffer.from(pass), b = Buffer.from(ADMIN_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Contraseña incorrecta' });
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token) VALUES (?)').run(token);
  res.cookie('jl_admin', token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 864e5, secure: req.secure });
  res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.cookies.jl_admin || '');
  res.clearCookie('jl_admin');
  res.json({ ok: true });
});
function auth(req, res, next) {
  const t = req.cookies.jl_admin;
  if (t && db.prepare("SELECT 1 FROM sessions WHERE token = ? AND created_at > datetime('now','-30 days')").get(t)) return next();
  res.status(401).json({ error: 'No autorizado' });
}
app.use('/api/admin', auth);

app.get('/api/admin/me', (req, res) => res.json({ ok: true }));

app.get('/api/admin/dashboard', (req, res) => {
  const q = sql => db.prepare(sql).get();
  const paid = "payment_status = 'pagado' AND status != 'cancelada'";
  res.json({
    sales_today: q(`SELECT COALESCE(SUM(total),0) v, COUNT(*) c FROM orders WHERE ${paid} AND date(created_at,'-3 hours') = date('now','-3 hours')`),
    sales_month: q(`SELECT COALESCE(SUM(total),0) v, COUNT(*) c FROM orders WHERE ${paid} AND strftime('%Y-%m',created_at,'-3 hours') = strftime('%Y-%m','now','-3 hours')`),
    pending_payment: q("SELECT COUNT(*) c FROM orders WHERE payment_status = 'pendiente' AND status != 'cancelada'").c,
    to_ship: q("SELECT COUNT(*) c FROM orders WHERE payment_status = 'pagado' AND shipping_status != 'entregado' AND shipping_status != 'enviado' AND status != 'cancelada'").c,
    products: q('SELECT COUNT(*) c FROM products').c,
    last7: db.prepare(`SELECT date(created_at,'-3 hours') d, COALESCE(SUM(total),0) v, COUNT(*) c FROM orders WHERE ${paid}
      AND date(created_at,'-3 hours') >= date('now','-3 hours','-6 days') GROUP BY d`).all(),
    recent: db.prepare('SELECT id, number, customer_name, total, payment_status, shipping_status, status, created_at FROM orders ORDER BY id DESC LIMIT 6').all(),
    low_stock: db.prepare('SELECT * FROM products').all().map(parseProduct).filter(p => totalStock(p) <= 2).map(p => ({ id: p.id, name: p.name, stock: totalStock(p), image: p.images[0] })),
  });
});

// Productos
app.get('/api/admin/products', (req, res) => {
  const rows = db.prepare('SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id DESC').all();
  res.json(rows.map(parseProduct).map(p => ({ ...p, total_stock: totalStock(p) === Infinity ? null : totalStock(p) })));
});
app.get('/api/admin/products/:id', (req, res) => {
  const p = parseProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id));
  p ? res.json(p) : res.status(404).json({ error: 'No encontrado' });
});
function productFields(b, id) {
  const num = v => (v === '' || v == null ? null : Number(v));
  return {
    name: String(b.name || '').trim() || 'Producto sin nombre',
    slug: uniqueSlug('products', b.slug || b.name, id),
    description: String(b.description || ''),
    price: Number(b.price) || 0,
    compare_price: num(b.compare_price),
    category_id: num(b.category_id),
    images: JSON.stringify(Array.isArray(b.images) ? b.images : []),
    variants: JSON.stringify((Array.isArray(b.variants) ? b.variants : []).filter(v => String(v.name || '').trim())
      .map(v => ({ name: String(v.name).trim(), stock: num(v.stock) }))),
    stock: num(b.stock),
    sku: String(b.sku || ''),
    visible: b.visible === false ? 0 : 1,
    featured: b.featured ? 1 : 0,
  };
}
app.post('/api/admin/products', (req, res) => {
  const f = productFields(req.body || {});
  const r = db.prepare(`INSERT INTO products (name, slug, description, price, compare_price, category_id, images, variants, stock, sku, visible, featured)
    VALUES (:name,:slug,:description,:price,:compare_price,:category_id,:images,:variants,:stock,:sku,:visible,:featured)`).run(f);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const f = productFields(req.body || {}, id);
  db.prepare(`UPDATE products SET name=:name, slug=:slug, description=:description, price=:price, compare_price=:compare_price, category_id=:category_id,
    images=:images, variants=:variants, stock=:stock, sku=:sku, visible=:visible, featured=:featured WHERE id=:id`).run({ ...f, id });
  res.json({ id });
});
app.patch('/api/admin/products/:id', (req, res) => {
  const b = req.body || {};
  if ('visible' in b) db.prepare('UPDATE products SET visible = ? WHERE id = ?').run(b.visible ? 1 : 0, req.params.id);
  if ('featured' in b) db.prepare('UPDATE products SET featured = ? WHERE id = ?').run(b.featured ? 1 : 0, req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/products/:id', (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(4).toString('hex') + (path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.jpg')),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif|avif)$/.test(file.mimetype)),
});
app.post('/api/admin/upload', upload.array('images', 10), (req, res) => {
  res.json({ urls: (req.files || []).map(f => '/uploads/' + f.filename) });
});

// Categorías
app.get('/api/admin/categories', (req, res) => {
  res.json(db.prepare('SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS count FROM categories c ORDER BY position, name').all());
});
app.post('/api/admin/categories', (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  if (!name) return res.status(400).json({ error: 'Falta el nombre' });
  const pos = db.prepare('SELECT COALESCE(MAX(position),0)+1 p FROM categories').get().p;
  db.prepare('INSERT INTO categories (name, slug, position) VALUES (?,?,?)').run(name, uniqueSlug('categories', name), pos);
  res.json({ ok: true });
});
app.put('/api/admin/categories/:id', (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  if (!name) return res.status(400).json({ error: 'Falta el nombre' });
  db.prepare('UPDATE categories SET name = ?, slug = ? WHERE id = ?').run(name, uniqueSlug('categories', name, Number(req.params.id)), req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/categories/:id', (req, res) => {
  db.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').run(req.params.id);
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Ventas
const parseOrder = o => o && ({ ...o, items: JSON.parse(o.items || '[]') });
app.get('/api/admin/orders', (req, res) => {
  res.json(db.prepare('SELECT * FROM orders ORDER BY id DESC').all().map(parseOrder));
});
app.get('/api/admin/orders/:id', (req, res) => {
  const o = parseOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id));
  o ? res.json(o) : res.status(404).json({ error: 'No encontrada' });
});
app.patch('/api/admin/orders/:id', (req, res) => {
  const b = req.body || {};
  const allowed = {
    payment_status: ['pendiente', 'pagado', 'reembolsado'],
    shipping_status: ['sin_empaquetar', 'empaquetado', 'enviado', 'entregado'],
    status: ['abierta', 'archivada', 'cancelada'],
  };
  const o = parseOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id));
  if (!o) return res.status(404).json({ error: 'No encontrada' });
  for (const [k, vals] of Object.entries(allowed)) {
    if (k in b && vals.includes(b[k])) db.prepare(`UPDATE orders SET ${k} = ? WHERE id = ?`).run(b[k], o.id);
  }
  if ('internal_notes' in b) db.prepare('UPDATE orders SET internal_notes = ? WHERE id = ?').run(String(b.internal_notes).slice(0, 2000), o.id);
  // Al cancelar, se devuelve el stock
  if (b.status === 'cancelada' && o.status !== 'cancelada') {
    for (const it of o.items) {
      const p = parseProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(it.product_id));
      if (!p) continue;
      if (p.variants.length) {
        const v = p.variants.find(v => v.name === it.variant);
        if (v && v.stock != null) { v.stock = Number(v.stock) + it.qty; db.prepare('UPDATE products SET variants = ? WHERE id = ?').run(JSON.stringify(p.variants), p.id); }
      } else if (p.stock != null) db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.qty, p.id);
    }
  }
  res.json(parseOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)));
});

// Clientes (a partir de las ventas)
app.get('/api/admin/customers', (req, res) => {
  res.json(db.prepare(`SELECT customer_email AS email, MAX(customer_name) AS name, MAX(customer_phone) AS phone,
    MAX(city) AS city, MAX(province) AS province, COUNT(*) AS orders,
    COALESCE(SUM(CASE WHEN payment_status='pagado' AND status!='cancelada' THEN total END),0) AS spent, MAX(created_at) AS last_order
    FROM orders GROUP BY lower(customer_email) ORDER BY last_order DESC`).all());
});

// Configuración
app.get('/api/admin/settings', (req, res) => res.json(getSettings()));
app.put('/api/admin/settings', (req, res) => {
  const b = req.body || {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    if (k in b) db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(b[k]));
  }
  res.json(getSettings());
});

// Rutas de las páginas
app.get(/^\/admin(\/.*)?$/, (req, res) => res.sendFile(path.join(__dirname, 'public/admin/index.html')));
app.get(/^\/(?!api|uploads).*/, (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));

app.listen(PORT, () => console.log(`Juana Love lista en http://localhost:${PORT}  ·  panel: http://localhost:${PORT}/admin`));
