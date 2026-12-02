import { build } from "esbuild";
await build({entryPoints:["cloud/standalone-worker.mjs"],outfile:"dist/worker/index.js",bundle:true,minify:true,
  format:"esm",platform:"browser",target:"es2022",define:{"process.env.NODE_ENV":'"production"'}});
console.log("Built standalone Agent API; no static user data or credentials bundled.");
