import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "lenlop-web",
    entrypoint: "./worker.mjs",
    compatibilityDate: "2026-06-01",
    domains: ["lenlop.dpdns.org", "admin.lenlop.dpdns.org"],
    env: {
      ADMIN_PROXY_SECRET: bindings.secret(),
      ADMIN_LOGIN_LIMIT: bindings.rateLimit({
        namespace: "18201",
        simple: { limit: 10, period: 60 },
      }),
    },
    previewUrls: false,
    workersDev: false,
  },
});
