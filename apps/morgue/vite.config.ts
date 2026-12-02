import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Public base path, read from `MORGUE_BASE` in the process environment at build time.
 * Local dev leaves it unset and gets `/`. The GitHub Pages build sets `MORGUE_BASE=/spectral-evidence/`.
 * Read from `process.env` directly: no `.env*` file is loaded (Vite `loadEnv` is not used).
 */
export function resolveBase(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value || value === "/") return "/";
  return `/${value.replace(/^\/+|\/+$/g, "")}/`;
}

export default defineConfig({
  base: resolveBase(process.env["MORGUE_BASE"]),
  plugins: [react()],
});
