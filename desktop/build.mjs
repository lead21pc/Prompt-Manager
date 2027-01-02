import { build } from 'esbuild';
await build({
  entryPoints: ['desktop/main.ts', 'desktop/preload.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
  outdir: 'desktop-dist',
  outExtension: { '.js': '.cjs' },
});
await build({
  entryPoints: ['desktop/backend.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['vite'],
  outfile: 'desktop-dist/backend.cjs',
});
