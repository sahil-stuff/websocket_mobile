# Build Environment & Backend Verification Rule

Whenever an agent or developer is **asked to build the app, export an APK/AAB, or provide commands to make a build**, you MUST strictly follow this pre-flight verification protocol:

## 1. Mandatory Rule for Production Builds
- **Production Builds MUST ALWAYS use the Render Cloud Backend**:
  - `EXPO_PUBLIC_API_BASE_URL`: `https://websocket-chat-app-docker.onrender.com/api`
  - `EXPO_PUBLIC_SOCKET_SERVER_URL`: `https://websocket-chat-app-docker.onrender.com`
- **NEVER** configure, recommend, or trigger a production build (`preview`, `production`, or release APK) that points to `localhost`, `10.0.2.2`, or a local LAN IP.
- **Local/Development Builds**: Only use local backend endpoints when the user explicitly requests a development/local build.

## 2. Pre-Flight Verification Checklist
Before executing or recommending any build commands:
1. **Automated Verification Script**:
   Run the pre-flight verification script to ensure the environment is 100% locked to Render:
   ```bash
   node scripts/verify-build-env.js
   ```
2. **Build Commands**:
   - `npm run build:apk` (automatically executes `node scripts/verify-build-env.js` before compiling)
   - `npm run build:apk:prod` (production release APK)
3. **Inspect Active Environment Configurations**:
   - Check `.env` vs `.env.production`.
   - Check `eas.json` profile being targeted (`preview` and `production` inject Render URLs).
   - Check `app.config.js` (`IS_PROD` toggles Render URLs).
   - Check `src/core/api/endpoints.ts` to ensure Render is the active endpoint in production.

## 3. Explicit User Confirmation
Always state explicitly in your response:
- The backend URL being baked into the binary (`https://websocket-chat-app-docker.onrender.com` for production).
- Any environment preparation steps (e.g. `cp .env.production .env`) required to guarantee Render connectivity.
