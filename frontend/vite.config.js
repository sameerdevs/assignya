import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // "/files" is gone: documents are served from the authenticated
      // /api/export/:id/download route now, not a public static mount.
      "/api": "http://localhost:4100",
    },
  },
});
