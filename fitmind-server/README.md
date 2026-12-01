# FitMind local persistence and optional MCP adapter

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

To connect a real browser result, click **导出 MotionReport** in the FitMind page and import the downloaded JSON:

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
