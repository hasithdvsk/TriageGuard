import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/health": "http://127.0.0.1:8000",
      "/triage": "http://127.0.0.1:8000",
      "/queue": "http://127.0.0.1:8000",
      "/override": "http://127.0.0.1:8000",
      "/overrides": "http://127.0.0.1:8000",
      "/metrics": "http://127.0.0.1:8000",
      "/samples": "http://127.0.0.1:8000",
      "/reference": "http://127.0.0.1:8000",
      "/simulation": "http://127.0.0.1:8000",
      "/assistant": "http://127.0.0.1:8000"
    }
  }
});
