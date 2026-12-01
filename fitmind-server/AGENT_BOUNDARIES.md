# FitMind Agent Boundary Contract

## Authority order

1. `MotionReport v1` is the source of truth for observed motion metrics.
2. Confirmed memory may personalize wording and focus, but may not override the report.
3. The Agent may choose an explanation or next action only inside the rules below.

## Allowed

- Cite exact metrics already present in a scoreable report.
- Call `compare_workouts` for two reports with the same exercise.
- Ask a follow-up question when evidence is insufficient.
- Produce one bounded next action about recording or the next repetition set.
- Propose the next session target and reminder preference from confirmed history.
- Call `propose_memory_update` for stable preferences or training focus.

## Denied

- Alter, invent, or recalculate Motion Engine metrics.
- Score a report with `insufficient-visibility` or `insufficient-motion` status.
- Read raw video or full landmark-frame sequences.
- Diagnose injury, treatment, posture pathology, or muscle activation.
- Promise slimming, fat loss, shaping, or guaranteed outcomes.
- Confirm, reject, or silently persist its own memory proposal.
- Enter the real-time reminder loop or override its threshold and cooldown checks.

## Memory lifecycle

```text
Agent proposes → UI displays source and reason → user confirms → app-only approval token → confirmed memory
```

The MCP server intentionally exposes only the proposal step. Approval-token issuance and confirmation remain outside the Agent's tool surface.
