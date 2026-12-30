/* STX Fuel Sheets — 인터넷(와이파이·데이터)이 없어도 열리게 하는 오프라인 저장
   인터넷이 되는 곳에서 한 번 열면 화면(index.html)과 글씨체를 휴대폰에 저장해 둡니다.
   앱 파일을 바꿨을 때는 아래 VERSION 숫자만 하나 올리면 새 버전으로 바뀝니다. */
const VERSION = 'stx-fuel-html-v1';
const FILES = ['./', './index.html'];
const FONT_CSS = [
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&display=swap',
  'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.min.css'
];
const FONT_HOST = /fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net/;

/* 글씨체 파일까지 미리 저장 (실패해도 앱 설치는 계속) */
async function saveFonts(cache) {
  for (const cssUrl of FONT_CSS) {
    try {
      const res = await fetch(cssUrl);
      if (!res.ok) continue;
      await cache.put(cssUrl, res.clone());
      const css = await res.text();
      const urls = [...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)]
        .map(m => new URL(m[1], cssUrl).href)
        .filter(u => !/Thin|ExtraLight|Light\./.test(u));   // 안 쓰는 얇은 굵기는 건너뜀
      await Promise.all(urls.map(u => cache.match(u).then(hit => hit || fetch(u).then(r => r.ok && cache.put(u, r)).catch(() => {}))));
    } catch (e) { /* 인터넷이 약하면 다음에 다시 */ }
  }
}

self.addEventListener('install', e => {
  // 파일 하나가 없어도 나머지는 저장되게 하나씩 저장 (index.html은 꼭 필요)
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.add(new Request('./index.html', { cache: 'reload' }));
    await Promise.all(FILES.filter(f => f !== './index.html').map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    await saveFonts(c);
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

/* 인터넷이 아예 없거나 너무 느리면(3초) 저장해 둔 화면을 바로 보여줌 */
function withTimeout(p, ms) {
  return new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); p.then(v => { clearTimeout(t); ok(v); }, err => { clearTimeout(t); no(err); }); });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 화면(index.html): 인터넷이 되면 항상 최신, 없거나 느리면 저장해 둔 것
  if (req.mode === 'navigate') {
    const net = fetch(req, { cache: 'no-store' }).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put('./index.html', c)); }
      return r;
    });
    e.respondWith(withTimeout(net, 3000).catch(() => caches.match('./index.html').then(hit => hit || net)));
    e.waitUntil(net.catch(() => {}));
    return;
  }

  // 글씨체: 저장된 것 먼저, 없으면 받아서 저장
  if (FONT_HOST.test(url.host)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); return r; })));
    return;
  }

  // 그 밖의 앱 파일(그림 등): 저장된 것 먼저
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
      return r;
    })));
  }
});
