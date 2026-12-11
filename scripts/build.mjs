import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'));

const distDir = resolve(rootDir, 'dist');
await rm(distDir, { recursive: true, force: true });
await mkdir(resolve(distDir, 'host'), { recursive: true });
await mkdir(resolve(distDir, 'client'), { recursive: true });
await mkdir(resolve(distDir, 'schema'), { recursive: true });

// 1. Build Node host entry (ESM)
await esbuild.build({
  entryPoints: [resolve(rootDir, 'src/host/index.ts')],
  outfile: resolve(distDir, 'host/index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  sourcemap: true,
});

// 2. Build pure protocol layer (ESM, platform-neutral: consumed by host, client and tests)
await esbuild.build({
  entryPoints: [resolve(rootDir, 'src/schema/index.ts')],
  outfile: resolve(distDir, 'schema/index.js'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  sourcemap: true,
});

// 3. Build browser client entry (CJS wrapped in dsh's window.__ModuleLoader__.load)
const clientResult = await esbuild.build({
  entryPoints: [resolve(rootDir, 'src/client/index.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  // 该入口内联了 echarts,未压缩约 1.4 MB;压缩可显著缩短插件加载时间。
  minify: true,
});

const rawClientCode = clientResult.outputFiles[0].text;
const wrappedClientCode = [
  `window.__ModuleLoader__.load({`,
  `  id: ${JSON.stringify(pkg.name)},`,
  `  factory: (require) => {`,
  `    var module = { exports: {} };`,
  `    var exports = module.exports;`,
  `    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });`,
  rawClientCode,
  `    return module.exports;`,
  `  }`,
  `});`,
  '',
].join('\n');

await writeFile(resolve(distDir, 'client/client.js'), wrappedClientCode, 'utf8');
console.log(
  `[build] Built host (dist/host/index.js), schema (dist/schema/index.js) and client (dist/client/client.js) for ${pkg.name}@${pkg.version}`
);
