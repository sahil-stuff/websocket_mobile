# AGENTS.md - Project Rules & Guidelines

## User Interaction Protocol

All AI assistant interactions in this codebase must comply with the user interaction protocol defined in [.agents/rules/user_workflow.md](file:///home/shahid/projects/WebSocket-Mobile/.agents/rules/user_workflow.md):

1. **Parse & Acknowledge**: Summarize prompt understanding and exact requirements.
2. **Consult & Confirm**: Consult the user on planned scope (files, bounds, analysis range) for complex tasks before taking action.
3. **Deep Execution & 2-Pass Verification**: Execute thoroughly without skipping steps, verifying both technical logic and UI/UX outcomes.

## Build & Release Protocol

Whenever asked to build the app, export an APK/AAB, or provide commands to make a build, you must comply with [.agents/rules/build_environment_verification.md](file:///home/shahid/projects/WebSocket-Mobile/.agents/rules/build_environment_verification.md):
- **Production Builds**: **MUST ALWAYS** be configured to use the **Render (Cloud Backend)** (`https://websocket-chat-app-docker.onrender.com`). Never produce or advise a production build pointing to local IP or localhost.
- **Local/Development Builds**: Only use local backend (`LAN/Emulator`) when explicitly asked for a local development build.
- Always verify that the active environment matches this rule before triggering or recommending build commands.

## Multi-Device Testing & Dynamic Routing Protocol

Whenever running or verifying the app across physical devices, emulators, or local development sessions, follow [.agents/rules/device_testing_environment.md](file:///home/shahid/projects/WebSocket-Mobile/.agents/rules/device_testing_environment.md):
- **Development/Testing**: Strictly target the local backend. Emulators use `10.0.2.2:4000`; physical USB devices use `localhost:4000` via `adb reverse tcp:4000 tcp:4000`. Never silently fall back to Render in development.
- **ADB Port Forwarding**: Ensure both `tcp:8081` (Metro) and `tcp:4000` (Backend) are reversed for attached physical devices.

## Astra Plan Implementation Reference

All implementations for the Alive Map, location services, and core mobile stability improvements must strictly follow:
- **Astra Implementation Blueprint**: [.agents/astra_plans_implementation_report.md](file:///home/shahid/projects/WebSocket-Mobile/.agents/astra_plans_implementation_report.md)
- **Source Plan Documents**: [astra_plans/](file:///home/shahid/projects/WebSocket-Mobile/astra_plans)


