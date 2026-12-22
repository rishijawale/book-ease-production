import { bindings, defineConfig } from "cf/config";
import { loadEnv } from "vite";

const localEnv = loadEnv("production", process.cwd(), "");
const supabaseUrl = process.env.SUPABASE_URL ?? localEnv.SUPABASE_URL;
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? localEnv.SUPABASE_PUBLISHABLE_KEY;
if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY before building BookEase.");
}

export default defineConfig({
  worker: {
    name: "book-ease-production",
    entrypoint: "@tanstack/react-start/server-entry",
    compatibilityDate: "2026-12-22",
    workersDev: true,
    env: {
      SUPABASE_URL: bindings.text(supabaseUrl),
      SUPABASE_PUBLISHABLE_KEY: bindings.text(supabasePublishableKey),
    },
  },
});
