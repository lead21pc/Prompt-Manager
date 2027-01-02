import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // The desktop content policy blocks data: fonts, so every font stays a file.
    build: { assetsInlineLimit: 0 },
    server: {
      fs: {
        // Keep backend JSON (including provider keys) out of Vite's static serving.
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**'],
      },
      // DISABLE_HMR=true turns off hot reload and file watching; the development-server test sets it.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
