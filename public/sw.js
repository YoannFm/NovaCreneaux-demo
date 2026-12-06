// Service worker de la demo : les adresses .../site/... sont servies par le PHP de la page (aucun serveur)
const SITE = new URL('site/', self.registration.scope).pathname;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || !(url.pathname + '/').startsWith(SITE)) return; // .../site et .../site/...
  event.respondWith(forward(event.request, url));
});

async function forward(request, url) {
  const page = (await self.clients.matchAll({ type: 'window' })).find((c) => !(new URL(c.url).pathname + '/').startsWith(SITE));
  if (!page) return new Response('Ouvrez la page de la démo.', { status: 503 });
  const headers = {};
  request.headers.forEach((v, k) => { if (k !== 'cookie') headers[k] = v; });
  const body = ['GET', 'HEAD'].includes(request.method) ? new ArrayBuffer(0) : await request.arrayBuffer();
  const response = await new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => resolve(e.data);
    page.postMessage({ type: 'request', request: { url: url.pathname + url.search, method: request.method, headers, body } }, [channel.port2, body]);
  });
  const out = new Headers();
  for (const [k, values] of Object.entries(response.headers)) if (k !== 'set-cookie') for (const v of values) out.append(k, v);
  return new Response([204, 304].includes(response.status) ? null : response.body, { status: response.status, headers: out });
}
