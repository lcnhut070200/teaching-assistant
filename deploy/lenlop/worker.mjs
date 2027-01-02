const teacherSite = "https://lenlop.dpdns.org";
const adminSite = "https://admin.lenlop.dpdns.org";
const adminPages = new Set([
  "/",
  "/accounts",
  "/invitations",
  "/notifications",
  "/support",
  "/audit-logs",
]);
const origin =
  "https://teaching-assistant-467661499119.asia-southeast1.run.app";

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const site = "https://" + url.hostname;
    const admin = site === adminSite;
    if (
      (!admin && site !== teacherSite) ||
      url.port ||
      url.username ||
      url.password
    )
      return new Response("Not found", { status: 404 });
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }

    const safe = ["GET", "HEAD"].includes(request.method);
    const path = url.pathname;
    const api = path.startsWith("/api/");
    if (safe && /^\/admin\/?$/.test(path))
      return Response.redirect(adminSite + "/", 302);
    if (admin && !api) {
      if (safe && adminPages.has(path.replace(/\/$/, "") || "/"))
        url.pathname = "/";
      else if (
        !safe ||
        !(path.startsWith("/assets/") || path === "/favicon.svg")
      )
        return new Response("Not found", { status: 404 });
    }
    if (
      (!admin && path.startsWith("/api/admin")) ||
      (admin && api && !["/api/session/", "/api/admin/"].includes(path))
    )
      return new Response("Forbidden", { status: 403 });

    const headers = new Headers(request.headers);
    // WSGI maps both hyphens and underscores to underscores.
    for (const key of [...headers.keys()])
      if (key.replaceAll("_", "-") === "x-lenlop-admin") headers.delete(key);
    const source = headers.get("Origin");
    const referrer = headers.get("Referer");
    if (
      !safe &&
      (source !== null ? source !== site : !referrer?.startsWith(site + "/"))
    )
      return new Response("Forbidden", { status: 403 });
    if (source === site) headers.set("Origin", origin);
    if (referrer?.startsWith(site + "/")) headers.set("Referer", origin + "/");
    if (admin && api) {
      if (!env.ADMIN_PROXY_SECRET || env.ADMIN_PROXY_SECRET.length < 32)
        return new Response("Unavailable", { status: 503 });
      if (path === "/api/session/" && request.method === "POST") {
        if (!env.ADMIN_LOGIN_LIMIT)
          return new Response("Unavailable", { status: 503 });
        const { success } = await env.ADMIN_LOGIN_LIMIT.limit({
          key: request.headers.get("CF-Connecting-IP") || "unknown",
        });
        if (!success)
          return Response.json(
            { error: "Quá nhiều yêu cầu. Hãy thử lại sau một phút." },
            {
              status: 429,
              headers: { "Retry-After": "60", "Cache-Control": "no-store" },
            },
          );
      }
      headers.set("x-lenlop-admin", env.ADMIN_PROXY_SECRET);
    }
    for (const key of [
      "host",
      "forwarded",
      "x-forwarded-host",
      "x-forwarded-proto",
    ])
      headers.delete(key);

    url.hostname = new URL(origin).hostname;
    const response = await fetch(url.href, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
      cache: "no-store",
    });
    const result = new Response(response.body, response);
    if (admin) result.headers.set("X-Robots-Tag", "noindex, nofollow");
    if (api || admin) result.headers.set("Cache-Control", "private, no-store");
    const location = result.headers.get("Location");
    if (location?.startsWith(origin + "/"))
      result.headers.set("Location", site + location.slice(origin.length));
    return result;
  },
};
