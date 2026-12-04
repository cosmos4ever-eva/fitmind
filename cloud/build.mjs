import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import "./build-browser-mcp.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const out = resolve(root, "dist/server");
await mkdir(out, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const assets = {};
for (const name of await readdir(root)) {
  if (!/^(fitmind-[\w-]+\.(html|js|mjs|css|svg)|index\.html|favicon\.svg)$/u.test(name)) continue;
  assets[`/${name}`] = { body: await readFile(resolve(root, name), "utf8"), type: `${types[extname(name)]}; charset=utf-8` };
}
await build({ stdin: { contents: `import { cloudFetch } from './cloud/worker.mjs';\nconst assets = ${JSON.stringify(assets)};\nexport default { fetch(request, env) { return cloudFetch(request, env, assets); } };`, resolveDir: root },
  outfile: resolve(out, "index.js"), bundle: true, minify: true, format: "esm", platform: "browser", target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' } });
console.log(`Bundled ${Object.keys(assets).length} public assets; no credentials or private data included.`);
