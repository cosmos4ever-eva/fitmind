// Public endpoint only. Never place a model key in this file.
// Temporary bridge until the user's independent Cloudflare Worker is verified.
export const HOSTED_AGENT_API = "https://fitmind-coach-eva.exquisitemyrtle17.chatgpt.site/api/agent";
export function agentApiRoot(hostname = globalThis.location?.hostname) {
  return hostname === "cosmos4ever-eva.github.io" ? HOSTED_AGENT_API : "./api/agent";
}
