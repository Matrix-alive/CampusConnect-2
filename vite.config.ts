import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function readLocalSupabaseEnv(): Record<string, string> {
  const envPath = path.resolve(__dirname, '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const result: Record<string, string> = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if ((key === 'VITE_SUPABASE_URL' || key === 'VITE_SUPABASE_PUBLISHABLE_KEY') && val) {
      result[key] = val;
    }
  }
  return result;
}

const localEnv = readLocalSupabaseEnv();
const defineOverrides: Record<string, string> = {};
if (localEnv.VITE_SUPABASE_URL) {
  defineOverrides['import.meta.env.VITE_SUPABASE_URL'] = JSON.stringify(
    localEnv.VITE_SUPABASE_URL,
  );
}
if (localEnv.VITE_SUPABASE_PUBLISHABLE_KEY) {
  defineOverrides['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY'] = JSON.stringify(
    localEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
}

export default defineConfig({
  define: defineOverrides,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        app: path.resolve(__dirname, 'app.html'),
      },
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
