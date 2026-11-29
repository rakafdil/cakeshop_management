import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const emptyNode = fileURLToPath(new URL("./src/shims/empty-node.ts", import.meta.url));

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "node:assert": emptyNode,
      "node:buffer": emptyNode,
      "node:crypto": emptyNode,
      "node:events": emptyNode,
      "node:fs": emptyNode,
      "node:http": emptyNode,
      "node:http2": emptyNode,
      "node:https": emptyNode,
      "node:net": emptyNode,
      "node:path": emptyNode,
      "node:process": emptyNode,
      "node:stream": emptyNode,
      "node:timers": emptyNode,
      "node:tls": emptyNode,
      "node:url": emptyNode,
      "node:util": emptyNode,
      "node:zlib": emptyNode,
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
  plugins: [
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
    }),
    nitro({
      preset: "cloudflare-module",
      cloudflare: {
        nodeCompat: true,
        deployConfig: true,
      },
      alias: {
        "node:assert": emptyNode,
        "node:buffer": emptyNode,
        "node:crypto": emptyNode,
        "node:events": emptyNode,
        "node:fs": emptyNode,
        "node:http": emptyNode,
        "node:http2": emptyNode,
        "node:https": emptyNode,
        "node:net": emptyNode,
        "node:path": emptyNode,
        "node:process": emptyNode,
        "node:stream": emptyNode,
        "node:timers": emptyNode,
        "node:tls": emptyNode,
        "node:url": emptyNode,
        "node:util": emptyNode,
        "node:zlib": emptyNode,
      },
    }),
    viteReact(),
  ],
});
