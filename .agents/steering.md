# 🎯 Mobile Application Development Steering Directive

**Source of Truth File**: [all_services.md](../all_services.md)  
**Primary Steering Doc**: [MOBILE_DEVELOPMENT_STEERING.md](../MOBILE_DEVELOPMENT_STEERING.md)

### 📌 Instructions for Autonomous Agents & Developers:
1. Always inspect `all_services.md` prior to editing or adding any screen, service, hook, or API endpoint in `WebSocket-Mobile`.
2. Do NOT create custom backend routes for mobile. All REST APIs (`/api/*`) and WebSockets are shared with the Web App.
3. Follow the 5 Sequential Milestones specified in `MOBILE_DEVELOPMENT_STEERING.md`.
4. Prior to generating builds or export commands, check [build_environment_verification.md](rules/build_environment_verification.md) to confirm backend target (Render vs Local).
5. For Alive Map and location architecture, strictly adhere to the [Astra Plan Implementation Report](astra_plans_implementation_report.md) and [astra_plans/](../astra_plans).


