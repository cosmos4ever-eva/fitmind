import { cloudFetch } from "./worker.mjs";
// Standalone API only: static files remain on GitHub Pages.
export default { fetch(request, env) { return cloudFetch(request, env); } };
