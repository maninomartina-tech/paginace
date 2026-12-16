// DEMO: corre la misma lógica de la tienda (core.js) dentro del navegador.
// Los datos quedan solo en este navegador (localStorage). PayPal se simula.
(function () {
  const KEY = 'jl_demo_v8', JAR = 'jl_demo_cookie';
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* lleno o bloqueado */ } },
  };
  let memDb = null;
  // Si la tienda y el panel están abiertos en dos pestañas, cada una ve lo que guarda la otra
  addEventListener('storage', e => { if (e.key === KEY) memDb = null; });
  const storage = {
    // 'db' es la tienda; otras claves (estadísticas por día) se guardan aparte
    async getJSON(key) { if (key && key !== 'db') { const v = ls.get(KEY + ':' + key); return v ? JSON.parse(v) : null; } if (memDb) return JSON.parse(memDb); const v = ls.get(KEY); memDb = v; return v ? JSON.parse(v) : null; },
    async setJSON(key, value) { if (key && key !== 'db') return ls.set(KEY + ':' + key, JSON.stringify(value)); memDb = JSON.stringify(value); ls.set(KEY, memDb); },
    async putFile(key, data, type) {
      let bin = ''; for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
      return `data:${type};base64,${btoa(bin)}`;
    },
  };
  const api = JLCore.createApi({ storage, adminPassword: 'juana2026', imgBase: 'img/', demo: true });
  try { navigator.sendBeacon = () => false; } catch {} // en la demo las estadísticas van por el fetch simulado
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.startsWith('/api/')) return realFetch(url, opts);
    let body = {}, files = [];
    if (typeof opts.body === 'string') { try { body = JSON.parse(opts.body); } catch {} }
    else if (opts.body instanceof FormData) {
      for (const f of opts.body.getAll('images')) if (typeof f !== 'string') files.push({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()) });
    }
    const r = await api.handle({ method: opts.method || 'GET', path: u.split('?')[0], body, cookies: { jl_admin: ls.get(JAR) || '' }, files });
    for (const c of r.cookies) if (c.name === 'jl_admin') ls.set(JAR, c.maxAge ? c.value : '');
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  };
  window.resetDemo = () => { try { localStorage.removeItem(KEY); localStorage.removeItem(JAR); sessionStorage.clear(); } catch {} memDb = null; location.reload(); };
})();
