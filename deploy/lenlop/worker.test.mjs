import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const site = "https://lenlop.dpdns.org";
const target =
  "https://teaching-assistant-467661499119.asia-southeast1.run.app";

test("reject unexpected hosts and cross-site posts before fetching", async (t) => {
  const network = t.mock.method(globalThis, "fetch", () => assert.fail());
  assert.equal(
    (await worker.fetch(new Request("https://example.org/"))).status,
    404,
  );
  for (const origin of ["null", site + ".invalid", "https://example.org"]) {
    const req = new Request(site + "/api/session/", {
      method: "POST",
      headers: { origin },
    });
    assert.equal((await worker.fetch(req)).status, 403);
  }
  const redirect = await worker.fetch(
    new Request("http://lenlop.dpdns.org/home?year=2027"),
  );
  assert.equal(redirect.headers.get("Location"), site + "/home?year=2027");
  assert.equal(network.mock.callCount(), 0);
});

test("keep sessions, request body, CSRF protection and public redirects", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, target + "/api/session/?year=2027");
    assert.equal(options.headers.get("Origin"), target);
    assert.equal(options.headers.get("Referer"), target + "/");
    assert.equal(options.headers.get("X-CSRFToken"), "sample");
    assert.equal(options.headers.get("Cookie"), "csrftoken=sample");
    assert.equal(options.redirect, "manual");
    assert.equal(await new Response(options.body).text(), "action=login");
    return new Response(null, {
      status: 302,
      headers: [
        ["Location", target + "/classes"],
        ["Set-Cookie", "sessionid=sample; Secure; HttpOnly"],
        ["Set-Cookie", "csrftoken=sample; Secure"],
      ],
    });
  });
  const result = await worker.fetch(
    new Request(site + "/api/session/?year=2027", {
      method: "POST",
      body: "action=login",
      headers: {
        cookie: "csrftoken=sample",
        "X-CSRFToken": "sample",
        origin: site,
        referer: site + "/home",
      },
    }),
  );
  assert.equal(result.headers.get("Location"), site + "/classes");
  assert.equal(result.headers.getSetCookie().length, 2);
  assert.equal(result.headers.get("Cache-Control"), "private, no-store");
});
