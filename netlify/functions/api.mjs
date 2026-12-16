// Función de Netlify: atiende /api/* y sirve las fotos subidas desde /uploads/*.
// Los datos y las fotos se guardan en Netlify Blobs (gratis, sin base de datos aparte).
import { getStore } from '@netlify/blobs';
import core from '../../lib/core.js';

const db = () => getStore({ name: 'juanalove', consistency: 'strong' });
const uploads = () => getStore({ name: 'juanalove-uploads' });

const storage = {
  getJSON: key => db().get(key, { type: 'json' }),
  setJSON: (key, value) => db().setJSON(key, value),
  async getVersioned(key) { const r = await db().getWithMetadata(key, { type: 'json' }); return r ? { value: r.data, version: r.etag } : { value: null, version: null }; },
  async setVersioned(key, value, version) {
    const r = await db().setJSON(key, value, version ? { onlyIfMatch: version } : { onlyIfNew: true });
    return r.modified ? (r.etag || null) : false;
  },
  async putFile(key, data, type) { await uploads().set(key, new Blob([data], { type }), { metadata: { type } }); return '/uploads/' + key; },
};

let api;
const getApi = () => api || (api = core.createApi({
  storage,
  adminPassword: process.env.ADMIN_PASSWORD,
  paypal: { clientId: process.env.PAYPAL_CLIENT_ID, secret: process.env.PAYPAL_SECRET, env: process.env.PAYPAL_ENV || 'sandbox' },
  mail: { apiKey: process.env.RESEND_API_KEY, from: process.env.MAIL_FROM },
  mp: { token: process.env.MP_ACCESS_TOKEN },
}));

// País y ciudad aproximados de la visita (Netlify los calcula; no se guarda la IP)
const geoOf = c => { const g = (c && c.geo) || {}; return { country: (g.country && g.country.name) || '', code: (g.country && g.country.code) || '', city: g.city || '' }; };

const parseCookies = h => Object.fromEntries((h || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));

export default async (req, context) => {
  const url = new URL(req.url);
  if (url.pathname.startsWith('/uploads/')) {
    const key = decodeURIComponent(url.pathname.slice('/uploads/'.length));
    const r = await uploads().getWithMetadata(key, { type: 'arrayBuffer' });
    if (!r) return new Response('No encontrado', { status: 404 });
    return new Response(r.data, { headers: { 'Content-Type': r.metadata.type || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
  }
  if (!process.env.ADMIN_PASSWORD && url.pathname.startsWith('/api/admin/')) {
    return Response.json({ error: 'Falta configurar ADMIN_PASSWORD en Netlify.' }, { status: 503 });
  }
  let body = {}, files = [];
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('application/json')) body = await req.json().catch(() => ({}));
  else if (ct.startsWith('multipart/form-data')) {
    const fd = await req.formData();
    for (const f of fd.getAll('images')) if (typeof f !== 'string') files.push({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) });
  }
  const r = await getApi().handle({ method: req.method, path: url.pathname, body, cookies: parseCookies(req.headers.get('cookie')), files, ip: (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '', origin: process.env.SITE_URL || url.origin, query: Object.fromEntries(url.searchParams), geo: geoOf(context) });
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  for (const c of r.cookies) headers.append('Set-Cookie', `${c.name}=${encodeURIComponent(c.value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${c.maxAge}`);
  return new Response(JSON.stringify(r.body), { status: r.status, headers });
};

export const config = { path: ['/api/*', '/uploads/*'] };
