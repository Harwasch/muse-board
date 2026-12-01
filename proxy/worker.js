// Panno relay for Replicate, as a Cloudflare Worker (same routes as modal_relay.py).
// Forwards only to api.replicate.com, replicate.delivery and fal's model list; stores nothing.
const ORIGINS = new Set(['https://harwasch.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000', 'null']);
const FILE_HOST = /^https:\/\/([a-z0-9-]+\.)*replicate\.delivery\/|^https:\/\/api\.replicate\.com\/v1\/files\//;
const PASS = ['authorization', 'content-type', 'prefer'];
const cors = (req, res) => {
  const o = req.headers.get('origin') || '', r = new Response(res.body, res);
  if (ORIGINS.has(o)) { r.headers.set('Access-Control-Allow-Origin', o); r.headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS'); r.headers.set('Access-Control-Allow-Headers', 'Authorization,Content-Type,Prefer'); r.headers.set('Access-Control-Max-Age', '86400'); r.headers.set('Vary', 'Origin'); }
  return r;
};
const forward = async (req, url) => {
  const h = new Headers(); for (const k of PASS) { const v = req.headers.get(k); if (v) h.set(k, v); }
  const r = await fetch(url, { method: req.method, headers: h, body: req.method === 'GET' ? undefined : req.body });
  const out = new Headers(); for (const k of ['content-type', 'content-length']) { const v = r.headers.get(k); if (v) out.set(k, v); }
  return new Response(r.body, { status: r.status, headers: out });
};
export default {
  async fetch(req) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return cors(req, new Response(null, { status: 204 }));
    if (u.pathname.startsWith('/v1/')) return cors(req, await forward(req, 'https://api.replicate.com' + u.pathname + u.search));
    if (u.pathname === '/dl') { const f = u.searchParams.get('u') || ''; return cors(req, FILE_HOST.test(f) ? await forward(req, f) : new Response('not allowed', { status: 400 })); }
    if (u.pathname === '/fal/v1/models') return cors(req, await forward(req, 'https://api.fal.ai/v1/models' + u.search));
    return cors(req, new Response('not found', { status: 404 }));
  }
};
