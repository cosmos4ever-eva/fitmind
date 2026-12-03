# Independent hosting

Portfolio: https://cosmos4ever-eva.github.io/
Frontend: https://cosmos4ever-eva.github.io/fitmind/fitmind-demo.html

Independent API: https://fitmind-agent.cosmos4ever-eva.workers.dev/api/agent

The frontend now uses the independent Cloudflare Worker. On 2026-12-03, live status, memory and knowledge calls returned HTTP 200 with LangGraph; Pages CORS preflight passed and unrelated origins were rejected. Old Sites deployments remain available for rollback but are no longer used by the Pages frontend.

## Deploy to your Cloudflare account

1. Complete Cloudflare signup and email verification yourself.
2. Run `npx wrangler login --device --browser=false --scopes account:read user:read workers:write workers_scripts:write` and authorize your account in the browser. Device authorization avoids localhost callback timeouts.
3. Run `npx wrangler secret put FITMIND_LLM_API_KEY --config wrangler.jsonc`; enter the provider key only in the hidden terminal prompt. Never put it in Git or chat. A new Worker may need creation when prompted.
4. Run `npm run deploy:worker`. Copy the actual workers.dev URL returned by deployment.
5. Verify GET `/api/agent/status` says configured, POST `/api/agent/chat` succeeds, and the GitHub Pages origin passes CORS. The API exposes no static files.
6. Replace HOSTED_AGENT_API in `fitmind-deployment.mjs` with the verified URL plus `/api/agent`, commit and push. Test from Pages before retiring the old backend.

The free/paid account plan and provider usage are controlled by your own Cloudflare and model accounts. Current rate limiting is per Worker isolate and intended for a demonstration, not account-level quota management.

## Browser-local records

Training reports and Agent memory are local to the site's origin. Existing Pages data stays in place. Data saved at the old chatgpt.site origin does not automatically transfer to Pages. Keep the old page available; do not clear its storage before a separate export/import migration.

## Validation

`npm test` checks the shared API and Agent. `npm run check:worker` builds and runs Wrangler's dry-run without publishing. Cloudflare account authentication and a model secret are still required for live deployment.
