// SSR build config — produces dist/server-ssr/entry-server.js, the bundle
// the Node server renders from at request time (server/_core/vite.ts).
//
// NOTE: this is intentionally minimal. It must NOT import
// vite-plugin-manus-runtime or @builder.io/vite-plugin-jsx-loc — neither
// is installed, and the previous version of this file was corrupted by a
// debug-collector plugin that interleaved its own code into it.
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

// @vitejs/plugin-react emits jsxDEV calls from react/jsx-dev-runtime in SSR
// builds even with dev:false; rewrite both the import specifier and the call
// names so the bundle resolves to the production jsx runtime.
const jsxRuntimeFix: Plugin = {
  name: "ssr-jsx-runtime-fix",
  enforce: "post",
  transform(code, id) {
    if (id.includes("dist/server-ssr")) return undefined;
    if (code.includes("jsxDEV") || code.includes("jsx-dev-runtime")) {
      return {
        code: code
          .replace(/from\s+"react\/jsx-dev-runtime"/g, 'from "react/jsx-runtime"')
          .replace(/jsxDEV/g, "jsx"),
        map: null,
      };
    }
    return undefined;
  },
};

export default defineConfig({
  mode: "production",
  plugins: [react({ jsxRuntime: "automatic", dev: false }), tailwindcss(), jsxRuntimeFix],
  resolve: {
    alias: {
      // SSR bundle must use the production jsx runtime — the deployed Node
      // runtime has no dev runtime dependency; the prod jsx runtime is
      // functionally identical for renderToString output.
      "react/jsx-dev-runtime": "react/jsx-runtime",
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    ssr: path.resolve(import.meta.dirname, "client", "src", "entry-server.tsx"),
    outDir: path.resolve(import.meta.dirname, "dist", "server-ssr"),
    emptyOutDir: true,
    rollupOptions: {
      output: { entryFileNames: "entry-server.js" },
    },
  },
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
});
