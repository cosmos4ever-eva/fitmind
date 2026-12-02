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

## Browser conversation authority

The HTTP planner is distinct from the optional MCP adapter. It returns an intent and memory candidates; it has no persistence tools. The browser applies explicit user directives (for example, “以后少打断我”) and reports the write. Inferred preferences require user confirmation. Only current-message evidence can create a candidate; historical turns cannot authorize restoring deleted preferences.

Session requirements override matching long-term preferences until session end or 30 minutes of inactivity. Session turns, temporary requirements and unconfirmed candidates expire together. Long-term browser memory retains source, reason and update time and can be deleted by conversation or UI. Repeated reminder dismissal may propose a preference, never silently persist it. The model cannot choose numeric reminder thresholds; deterministic policy code interprets supported preferences.
