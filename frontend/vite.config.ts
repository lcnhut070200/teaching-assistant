import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:8000", changeOrigin: false } },
  },
  plugins: [
    react(),
    tailwind(),
    {
      name: "local-admin",
      configureServer(server) {
        if (process.env.LOCAL_ADMIN_HOST !== "1") return;
        server.middlewares.use((req, res, next) => {
          if (
            (req.method === "GET" || req.method === "HEAD") &&
            /^\/admin\/?(?:\?|$)/.test(req.url ?? "")
          ) {
            res.writeHead(302, { Location: "http://admin.localhost:5188/" });
            res.end();
          } else next();
        });
      },
    },
  ],
});
