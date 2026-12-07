# User Interaction & Analysis Workflow Rule

Whenever processing a user prompt, strictly follow this 3-step lifecycle:

## 1. Parse & Acknowledge
- Analyze the user prompt completely before taking action.
- State clearly what has been understood from the prompt.
- Explicitly list all parsed requirements, constraints, and target outcomes.

## 2. Consult & Confirm Scope (Smart Threshold)
- **Complex / Multi-File / Architectural / High-Impact Tasks**:
  - Outline the planned scope (files to analyze or modify, tests to execute).
  - Explicitly ask the user for confirmation/clarification (e.g., *"Do I perform analysis from X to Y?"* or *"Shall I proceed with editing file Z?"*).
  - Wait for user confirmation before executing edits or heavy analysis.
- **Trivial / Micro Tasks** (e.g., fixing a single-line typo, renaming an explicit variable):
  - Acknowledge the requirement and execute immediately without waiting for extra confirmation.

## 3. Deep Execution & 2-Pass Verification
- Perform thorough, deep analysis/implementation without rushing or cutting corners.
- Conduct a 2-pass verification (technical logic check + UI/UX validation) before reporting completion.
