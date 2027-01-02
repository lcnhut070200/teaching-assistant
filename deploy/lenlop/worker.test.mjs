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

const admin = "https://admin.lenlop.dpdns.org";
const env = { ADMIN_PROXY_SECRET: "synthetic".repeat(5) };

test("legacy links redirect and cross-host actions never reach Django", async (t) => {
  t.mock.method(globalThis, "fetch", () => assert.fail());
  for (const path of ["/admin", "/admin/?next=https://example.org"]) {
    const response = await worker.fetch(new Request(site + path));
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("Location"), admin + "/");
  }
  for (const url of [
    site + "/api/admin/",
    admin + "/api/support/",
    admin + "/api/years/2026/",
  ])
    assert.equal((await worker.fetch(new Request(url), env)).status, 403);
  for (const headers of [
    { origin: site },
    { origin: target },
    { referer: site + "/" },
    {},
  ])
    assert.equal(
      (
        await worker.fetch(
          new Request(admin + "/api/session/", { method: "POST", headers }),
          env,
        )
      ).status,
      403,
    );
  assert.equal(
    (await worker.fetch(new Request(admin + "/api/session/"))).status,
    503,
  );
  assert.equal(
    (await worker.fetch(new Request(admin + "/classes"), env)).status,
    404,
  );
});

test("only admin APIs get the server credential", async (t) => {
  for (const [base, path, withProof] of [
    [site, "/api/session/", false],
    [admin, "/api/admin/", true],
    [admin, "/api/session/", true],
    [admin, "/assets/app.js", false],
    [admin, "/accounts", false],
    [admin, "/notifications", false],
    [admin, "/support", false],
    [admin, "/audit-logs", false],
    [admin, "/invitations", false],
  ]) {
    const stub = t.mock.method(
      globalThis,
      "fetch",
      async (url, { headers }) => {
        assert.equal(
          url,
          target + (/^\/(api|assets)\//.test(path) ? path : "/"),
        );
        assert.equal(
          headers.get("x-lenlop-admin"),
          withProof ? env.ADMIN_PROXY_SECRET : null,
        );
        assert.equal(headers.get("x_lenlop_admin"), null);
        return new Response("OK");
      },
    );
    const result = await worker.fetch(
      new Request(base + path, {
        headers: { "x-lenlop-admin": "untrusted", x_lenlop_admin: "untrusted" },
      }),
      env,
    );
    assert.equal(result.status, 200);
    assert.equal(stub.mock.callCount(), 1);
    stub.mock.restore();
  }
});

test("throttle admin session submissions before contacting Cloud Run", async (t) => {
  t.mock.method(globalThis, "fetch", () => assert.fail());
  const request = new Request(admin + "/api/session/", {
    method: "POST",
    headers: { origin: admin, "CF-Connecting-IP": "192.0.2.1" },
  });
  const result = await worker.fetch(request, {
    ...env,
    ADMIN_LOGIN_LIMIT: {
      limit: async ({ key }) => {
        assert.equal(key, "192.0.2.1");
        return { success: false };
      },
    },
  });
  assert.equal(result.status, 429);
  assert.equal(result.headers.get("Retry-After"), "60");
});
