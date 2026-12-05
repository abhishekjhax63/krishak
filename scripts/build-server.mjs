import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * Bundles the KRISHAK Express backend into ONE self-contained ESM file that the
 * Vercel serverless entry (`api/index.ts`) imports.
 *
 * Why this is required: Vercel's Node builder transpiles each traced `.ts` file
 * to `.js` individually instead of bundling them. The project relies on Vite's
 * extensionless import resolution (`from './sowingAdvisor'`), which Node's ESM
 * loader rejects at runtime with ERR_MODULE_NOT_FOUND. Bundling here resolves
 * every relative import at build time, so production never hits that error.
 *
 * Node built-ins and every `node_modules` package stay external (Vercel ships
 * them with the function); only the project's own sources are inlined.
 */
const outputDir = path.resolve(process.cwd(), 'server-bundle');
const outputFile = path.join(outputDir, 'server.mjs');

await mkdir(outputDir, { recursive: true });

const result = await build({
  entryPoints: [path.resolve(process.cwd(), 'server.ts')],
  outfile: outputFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // Keep every dependency external so Vercel resolves them from node_modules.
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
  metafile: true,
  banner: {
    // Some transitive CommonJS dependencies still expect a `require` in scope.
    js: "import { createRequire as __krishakCreateRequire } from 'node:module';\nconst require = __krishakCreateRequire(import.meta.url);",
  },
});

const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0;
console.log(`[build-server] bundled server.ts -> server-bundle/server.mjs (${bytes} bytes)`);
