// Servidor local para probar la tienda en la compu: npm start → http://localhost:3000 (tienda) y /admin (panel).
// En internet la tienda corre en Netlify (ver netlify/functions/api.mjs); la lógica es la misma: lib/core.js
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const { createApi } = require('./lib/core');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOADS = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

// Guardado en archivos: data/db.json y data/uploads/
const versions = {};
const storage = {
  async getJSON(key) { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, key + '.json'), 'utf8')); } catch { return null; } },
  async setJSON(key, value) { const f = path.join(DATA_DIR, key + '.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(value)); fs.renameSync(f + '.tmp', f); },
  // Versión en memoria: evita que dos pedidos simultáneos se pisen.
  async getVersioned(key) { return { value: await this.getJSON(key), version: versions[key] || 0 }; },
  async setVersioned(key, value, version) { if ((versions[key] || 0) !== (version || 0)) return false; await this.setJSON(key, value); return (versions[key] = (versions[key] || 0) + 1); },
  async putFile(key, data, type) { fs.writeFileSync(path.join(UPLOADS, path.basename(key)), Buffer.from(data)); return '/uploads/' + key; },
};

const api = createApi({
  storage,
  adminPassword: process.env.ADMIN_PASSWORD || 'juana2026',
  paypal: { clientId: process.env.PAYPAL_CLIENT_ID, secret: process.env.PAYPAL_SECRET, env: process.env.PAYPAL_ENV || 'sandbox' },
  mail: { apiKey: process.env.RESEND_API_KEY, from: process.env.MAIL_FROM },
  mp: { token: process.env.MP_ACCESS_TOKEN },
});

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(UPLOADS, { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public')));

app.all(/^\/api\//, async (req, res) => {
  let files = [];
  if ((req.headers['content-type'] || '').startsWith('multipart/form-data')) {
    // Igual que Netlify: se lee el formulario con la API web estándar
    const chunks = []; for await (const c of req) chunks.push(c);
    const fd = await new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] } }).formData();
    for (const f of fd.getAll('images')) if (typeof f !== 'string') files.push({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) });
  }
  const r = await api.handle({ method: req.method, path: req.path, body: req.body, cookies: req.cookies, files, ip: req.ip, origin: process.env.SITE_URL || `${req.protocol}://${req.get('host')}`, query: req.query });
  for (const c of r.cookies) res.cookie(c.name, c.value, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: c.maxAge * 1000 });
  res.status(r.status).json(r.body);
});

app.listen(PORT, () => console.log(`Juana Love en http://localhost:${PORT}  ·  panel: http://localhost:${PORT}/admin`));
