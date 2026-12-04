# FitMind browser MCP and local persistence

## Active browser integration

The web conversation uses `src/browser-mcp.mjs`, bundled as `../fitmind-mcp-browser.mjs`, with the official MCP Client, McpServer and InMemoryTransport. It reads the existing browser history and preferences directly through host adapters. No JSON import or separate server process is needed. Tools: `read_training_history`, `read_workout`, `compare_workouts`, `read_preferences`, `apply_preferences`. Preference writes require a one-use application grant and an unchanged prior snapshot; inferred preferences require user confirmation. Run `npm run build:mcp` from the repository root after installing both root and fitmind-server dependencies.

The following SQLite/stdio adapter is independent of the browser integration and does not synchronize browser data.

This folder is the optional persistence seam behind the browser motion prototype. It stores only structured `MotionReport v1` documents; it does not receive or persist raw videos or landmark frames. The MCP server is an adapter for model hosts and external integrations, not part of the real-time reminder loop.

## Run the boundary demo

```powershell
npm install
npm run demo
```

The demo saves a workout, creates a grounded coach response, writes one expiring short-term session turn, and creates an **unconfirmed** long-term-memory candidate.

## Start the MCP server

```powershell
npm run start:mcp
```

The stdio server exposes:

- Resource `fitmind://workouts/{workoutId}/report`: immutable deterministic motion evidence.
- Resource `fitmind://users/{userId}/memory`: confirmed long-term memory only.
- Tool `compare_workouts`: same-exercise, scoreable-report comparison.
- Tool `propose_memory_update`: creates a candidate but cannot confirm it.

For a separately obtained structured MotionReport JSON fixture, the independent SQLite demo supports:

```powershell
npm run import:report -- "C:\path\to\workout.motion-report.json"
```

When the Agent proposes memory, confirmation is a separate user/app action rather than an MCP tool:

```powershell
npm run memory:confirm -- "candidate-id"
```

Example host configuration:

```json
{
  "mcpServers": {
    "fitmind": {
      "command": "node",
      "args": ["C:/Users/wangp/Documents/ChatGPT/个人网站/portfolio-website/fitmind-server/src/mcp-server.mjs"],
      "env": {
        "FITMIND_DB_PATH": "C:/Users/wangp/Documents/ChatGPT/个人网站/portfolio-website/fitmind-server/data/fitmind.sqlite"
      }
    }
  }
}
```

## Agent seam

The model may read reports and confirmed memory, call deterministic comparison, explain evidence, and propose memory. It cannot modify motion metrics, interpret refused reports as scores, confirm its own memory proposal, access raw video, diagnose injury, infer muscle activation, or promise body-composition outcomes.

`coach-boundary.mjs` validates model-shaped output after generation. In a later LLM integration, invalid output must fail closed and be replaced with a safe refusal, never shown as unchecked advice.

## Conversational HTTP adapter

Run `npm run start:agent` to serve the app and `/api/agent/chat` at http://127.0.0.1:8787. Configure FITMIND_LLM_API_KEY, FITMIND_LLM_BASE_URL and FITMIND_LLM_MODEL as process environment variables. `.env.example` is documentation only, not auto-loaded. With DEEPSEEK_API_KEY alone, the default provider is DeepSeek (deepseek-flash). JSON mode follows https://api-docs.deepseek.com/guides/json_mode/ .

The adapter binds loopback, allows same-origin requests, limits input size, and never returns upstream error bodies. It is a local development service, not an authenticated public deployment. The API key stays server-side. It sends only bounded conversation and preference context to the provider; motion reports are handled by deterministic browser tools.

Browser Agent memory uses sessionStorage/localStorage and is separate from this folder's optional MCP SQLite demonstration. The model proposes a plan, the application validates it and executes browser MCP tools. Explicit user instructions authorize preference writes; inferred preferences require a separate user confirmation. Knowledge answers still use the existing cited, refusal-capable retrieval templates rather than unconstrained model generation.

## LangChain and LangGraph runtime

Install root dependencies with `npm ci` before starting the local adapter. `agent-provider.mjs` uses ChatOpenAI; `agent-graph.mjs` uses real StateGraph nodes, conditional edges and LangChain tools. The graph stages memory candidates without writes, runs bounded lexical knowledge retrieval, and delegates private report tools to the browser. The browser augments knowledge retrieval with local BGE embeddings. No LangSmith tracing is enabled by this app and no persistent graph checkpoint is configured. `cloud/build.mjs` uses esbuild to bundle the framework for the Worker runtime.
