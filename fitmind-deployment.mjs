// Public endpoint only. Never place a model key in this file.
// Independent Cloudflare Worker, verified on 2026-12-03.
export const HOSTED_AGENT_API = "https://fitmind-agent.cosmos4ever-eva.workers.dev/api/agent";
export function agentApiRoot(hostname = globalThis.location?.hostname) {
  return hostname === "cosmos4ever-eva.github.io" ? HOSTED_AGENT_API : "./api/agent";
}
