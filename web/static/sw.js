// Made by the build from tools/kit/sw.template.js. Keeps lessons for reading without a connection.
const CACHE = "ai-frameworks-d9a531b47d", SHELL = ["./","library/","built.js","app.js","backend.js","chapters.js","chart-list.js","chooser.js","config.js","course.js","demo.js","icons.js","kit/address.js","kit/calm.css","kit/charts.js","kit/deck.js","kit/diagram.js","kit/download.js","kit/find.js","kit/kit.css","kit/lessons.js","kit/library.js","kit/paths.js","kit/practice.js","kit/reader.js","kit/saved.js","kit/shell.js","kit/slides.css","kit/slides.js","kit/text.js","lanes.js","minutes.js","promptuary.css","scene.js","scenes.js","style.css","team.js","util.js","favicon.svg","manifest.webmanifest","questions.json","search.json","words.json","fonts/inter.woff2","fonts/inter-italic.woff2","fonts/jetbrains-mono.woff2","vendor/charts.js","vendor/motion.js","data/course.json","data/snippets.json","img/temporal-history.png","img/temporal-list.png","img/temporal-retry.png","img/temporal-timeline.png","chapters/welcome.html"];
addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => skipWaiting())));
addEventListener("activate", (e) => e.waitUntil((async () => {
  // Lessons kept by the version before this one move over, so an update never empties the offline copy.
  const now = await caches.open(CACHE);
  for (const name of (await caches.keys()).filter((n) => n.startsWith("ai-frameworks-") && n !== CACHE)) {
    const old = await caches.open(name);
    for (const request of await old.keys()) if (!(await now.match(request))) await now.put(request, await old.match(request));
    await caches.delete(name);
  }
  await clients.claim();
})()));
// The network first, so a new version shows at once. The copy is for when there is no network.
addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/api/")) return;
  e.respondWith(fetch(e.request).then((response) => {
    if (response.ok) { const copy = response.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return response;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? caches.match(url.pathname === new URL("./", location.href).pathname ? "./" : new URL("library/", location.href)) : Response.error())));
});
