import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" keeps every asset path relative, so the same build works
// on GitHub Pages (/dad-notes/) or any other host.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
