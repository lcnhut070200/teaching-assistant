import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "lenlop-web",
    entrypoint: "./worker.mjs",
    compatibilityDate: "2026-06-01",
    domains: ["lenlop.dpdns.org"],
    previewUrls: false,
    workersDev: false,
  },
});
