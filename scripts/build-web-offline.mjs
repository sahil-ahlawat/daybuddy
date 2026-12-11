import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const rawBase = process.env.EXPO_BASE_URL ?? process.env.EXPO_PUBLIC_BASE_URL ?? '';
const BASE_PREFIX = rawBase ? `/${rawBase.replace(/^\/+|\/+$/g, '')}` : '';

if (!fs.existsSync(DIST_DIR)) {
  throw new Error('dist/ directory not found. Run `expo export --platform web` first.');
}

const icon192 = path.join(ROOT, 'assets', 'brand', 'pwa-192.png');
const icon512 = path.join(ROOT, 'store', 'google-play', 'app-icon-512.png');
if (fs.existsSync(icon192)) {
  fs.copyFileSync(icon192, path.join(DIST_DIR, 'pwa-192.png'));
}
if (fs.existsSync(icon512)) {
  fs.copyFileSync(icon512, path.join(DIST_DIR, 'pwa-512.png'));
}

const scopeUrl = BASE_PREFIX ? `${BASE_PREFIX}/` : '/';

const manifest = {
  name: 'DayBuddy — Daily Task & Reminder Companion',
  short_name: 'DayBuddy',
  description:
    'Private offline-first daily planner with gentle reminders, morning focus quotes, stats, and optional PIN lock.',
  start_url: scopeUrl,
  scope: scopeUrl,
  display: 'standalone',
  background_color: '#10100E',
  theme_color: '#D4A64D',
  icons: [
    { src: `${BASE_PREFIX}/pwa-192.png`, sizes: '192x192', type: 'image/png' },
    { src: `${BASE_PREFIX}/pwa-512.png`, sizes: '512x512', type: 'image/png' },
  ],
};

fs.writeFileSync(
  path.join(DIST_DIR, 'manifest.webmanifest'),
  JSON.stringify(manifest, null, 2) + '\n',
  'utf8',
);

function walkDir(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkDir(full));
    } else if (entry.isFile() && entry.name !== 'sw.js' && entry.name !== '.htaccess') {
      out.push(full);
    }
  }
  return out;
}

const files = walkDir(DIST_DIR).sort();
const hash = crypto.createHash('sha256');
const precacheUrls = new Set([scopeUrl]);

for (const file of files) {
  const rel = '/' + path.relative(DIST_DIR, file).split(path.sep).join('/');
  const publicUrl = `${BASE_PREFIX}${rel}`;
  precacheUrls.add(publicUrl);
  hash.update(publicUrl);
  hash.update(fs.readFileSync(file));

  if (file.endsWith('.html')) {
    let html = fs.readFileSync(file, 'utf8');
    if (!html.includes('manifest.webmanifest')) {
      html = html.replace(
        '</head>',
        `  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';" />\n  <link rel="manifest" href="${BASE_PREFIX}/manifest.webmanifest" />\n  <meta name="theme-color" content="#10100E" />\n</head>`,
      );
      fs.writeFileSync(file, html, 'utf8');
    }
  }
}

const cacheVersion = `daybuddy-${hash.digest('hex').slice(0, 12)}`;
const urlListJson = JSON.stringify(Array.from(precacheUrls).sort(), null, 2);
const fallbackHtml = `${BASE_PREFIX}/index.html`;

const swSource = `/* Auto-generated offline Service Worker for DayBuddy */
const CACHE_NAME = ${JSON.stringify(cacheVersion)};
const PRECACHE_URLS = ${urlListJson};
const FALLBACK_HTML = ${JSON.stringify(fallbackHtml)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    event.respondWith(Response.error());
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const normalizedUrl = new URL(url.pathname, self.location.origin).toString();
      const cached =
        (await cache.match(request, { ignoreSearch: true })) ||
        (await cache.match(normalizedUrl)) ||
        (request.mode === 'navigate' ? await cache.match(FALLBACK_HTML) : undefined);

      if (cached) {
        return cached;
      }

      const networkResponse = await fetch(request);
      if (networkResponse.ok && networkResponse.status === 200) {
        cache.put(normalizedUrl, networkResponse.clone()).catch(() => {});
      }
      return networkResponse;
    })
  );
});
`;

fs.writeFileSync(path.join(DIST_DIR, 'sw.js'), swSource, 'utf8');
console.log(
  `Generated DayBuddy offline web bundle: ${cacheVersion} (${precacheUrls.size} precached local assets, base=${scopeUrl})`,
);
