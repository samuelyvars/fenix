import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [tailwindcss(), sveltekit()],

  // Vite options tailored for Tauri (applied in `tauri dev` and `tauri build`)
  // 1. don't hide Rust errors
  clearScreen: false,
  // 2. Tauri expects a fixed port
  server: {
    port: 1420,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    // 3. don't watch src-tauri
    watch: { ignored: ["**/src-tauri/**"] },
  },
}));
