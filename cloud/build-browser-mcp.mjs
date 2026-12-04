import { build } from "esbuild";
await build({ entryPoints:["fitmind-server/src/browser-mcp.mjs"], outfile:"fitmind-mcp-browser.mjs", bundle:true, minify:true,
  format:"esm", platform:"browser", target:"es2022", legalComments:"eof" });
console.log("Built browser MCP client/server bundle.");
