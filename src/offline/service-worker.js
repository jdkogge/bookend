// The service worker: lets Bookended open with no internet.
//
// A service worker is a small script the browser keeps for this site. On
// the first visit it saves a copy of the app's own files (not student
// data, which is already in IndexedDB) in the browser's storage. After
// that, the app opens from that copy, online or not.
//
// This file is a template. When the app is built (npm run build),
// vite.config.js puts the list of the app's files (FILES) and a version
// (VERSION) at the top and saves it as sw.js. While developing
// (npm run dev) it isn't used, so code changes always show right away.
//
// Updates: whenever the app is opened online, the browser checks sw.js.
// If the app has changed, the new copy is saved in the background and
// waits. The app then shows "A new version of Bookended is ready" with a
// Reload button (src/ui/offline.js), so nothing changes mid-grading.

/* global VERSION, FILES */

const CACHE = `bookended-${VERSION}`;

// Save every file of this version. cache: "reload" skips the browser's
// ordinary cache, so the copy is fresh from the site.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))),
  );
});

// When this version takes over, delete older versions' copies.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("bookended-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// The app's Reload button asks the waiting version to take over.
self.addEventListener("message", (event) => {
  if (event.data === "update-now") self.skipWaiting();
});

// Answer from the saved copy when it has the file; otherwise use the
// internet as usual (for example, the source code download).
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // Opening the app (any page: the page is chosen after "#") uses the saved index.html.
      // (Other addresses, like the source code download, go on below.)
      const opensApp = request.mode === "navigate" && /\/(index\.html)?$/.test(new URL(request.url).pathname);
      if (opensApp) return (await cache.match("index.html")) ?? fetch(request);
      // ignoreSearch: icons are linked as favicon-32.png?v=..., saved as favicon-32.png.
      // ignoreVary: some hosts mark files "Vary: Origin", and the page's
      // request for its scripts carries an Origin the saved copy didn't.
      return (await cache.match(request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request);
    }),
  );
});
