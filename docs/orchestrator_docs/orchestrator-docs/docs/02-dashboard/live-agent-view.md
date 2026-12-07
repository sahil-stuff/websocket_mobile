# Live Agent View

Answers: which agent is working on which issue, right now.

## Layout
Grid of cards, one per active attempt, plus a queue strip and a finished strip.

### Attempt card
```
[persona badge] dev        model: nim/nemotron-large     attempt 2/3
Issue: Fix SQL injection in app/routes.py:42   [severity: high]   [tool: semgrep]
Stage: Editing → Testing → Gates → PR        (stepper)
Last action: edited app/routes.py (+12 −4)
Live tail: last 8 log lines (streaming)
tokens 14.2k   time 03:41   branch orc/ab12/a2
[Open issue] [Open transcript] [Cancel]
```

## Features
- Live updates via SSE (`attempt.*`, `gate.*`).
- Filter by persona, model, project, severity.
- Queue strip: waiting tasks with reason (waiting for slot, path conflict, provider cooling).
- Capacity bar: sandbox slots used.
- Provider banner when a provider is cooling or failing over.
- Click-through to full transcript with pause-follow toggle.
- Sound/toast on needs-human.

## Agent roster panel
Persona list with current load, 24h success rate, average duration, and preferred model per persona (from analytics).
