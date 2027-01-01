const site = "https://lenlop.dpdns.org";
const origin =
  "https://teaching-assistant-467661499119.asia-southeast1.run.app";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== "lenlop.dpdns.org" || url.port)
      return new Response("Not found", { status: 404 });
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }

    const headers = new Headers(request.headers);
    const source = headers.get("Origin");
    // Validate against the public site before translating Django's origin checks.
    if (source && source !== site && !["GET", "HEAD"].includes(request.method))
      return new Response("Forbidden", { status: 403 });
    if (source === site) headers.set("Origin", origin);
    const referrer = headers.get("Referer");
    if (referrer?.startsWith(site + "/")) headers.set("Referer", origin + "/");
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
    if (url.pathname.startsWith("/api/"))
      result.headers.set("Cache-Control", "private, no-store");
    const location = result.headers.get("Location");
    if (location?.startsWith(origin + "/"))
      result.headers.set("Location", site + location.slice(origin.length));
    return result;
  },
};
