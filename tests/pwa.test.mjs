import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("installed app targets the protected dashboard with correctly sized icons", () => {
  const app = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
  assert.equal(app.start_url, "/dashboard");
  assert.equal(app.display, "standalone");
  for (const icon of [...app.icons, { src: "/apple-touch-icon.png", sizes: "180x180" }]) {
    const data = readFileSync("public" + icon.src);
    assert.equal(data.readUInt32BE(16) + "x" + data.readUInt32BE(20), icon.sizes);
  }
});

test("worker caches public fallback only and bypasses API and external requests", async () => {
  const events = {};
  const origin = "https://bookease.live";
  let online = true;
  const cached = [];
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    self: {
      location: { origin },
      addEventListener: (name, fn) => (events[name] = fn),
      skipWaiting() {},
    },
    fetch: async () => {
      if (!online) throw Error("offline");
      return "network";
    },
    caches: {
      open: async () => ({ addAll: async (paths) => cached.push(...paths) }),
      match: async (path) => cached.find((item) => item === path),
    },
  });
  let response;
  events.install({ waitUntil: (p) => (response = p) });
  await response;
  assert.deepEqual(cached, ["/offline.html", "/apple-touch-icon.png"]);
  function request(options = {}) {
    response = undefined;
    events.fetch({
      request: { url: origin + "/dashboard", method: "GET", mode: "navigate", ...options },
      respondWith: (p) => (response = p),
    });
    return response;
  }
  assert.equal(await request(), "network");
  online = false;
  assert.equal(await request(), "/offline.html");
  assert.equal(request({ mode: "cors", url: origin + "/api/bookings" }), undefined);
  assert.equal(request({ method: "POST" }), undefined);
  assert.equal(request({ url: "https://example.com/" }), undefined);
});
