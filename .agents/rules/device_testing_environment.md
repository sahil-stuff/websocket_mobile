# Multi-Device Testing & Dynamic Backend Routing Directive

This rule defines the mandatory protocol for testing the application on Android Emulators, Physical Android Devices via USB debugging, and Production release builds.

---

## 1. Core Routing Architecture

The application strictly distinguishes between **Development/Testing (`__DEV__`)** and **Production (`APP_ENV === 'production'`)**:

### A. Development & Local Testing Mode (`__DEV__ = true`)
- **Strict Local Target**: Development and testing sessions must **always target the local machine backend (`localhost:4000`)**.
- **No Silent Cloud Fallback**: During local development, the app must **never** silently rotate or fall back to the Render cloud backend. If the local backend cannot be reached, the app must display an actionable diagnostic warning rather than creating split-brain test state.
- **Dynamic Device Resolution**:
  1. **Android Emulator**: Resolves to `http://10.0.2.2:4000` (the emulator's built-in gateway to the host PC).
  2. **Physical Device over USB Debugging**: Resolves to `http://localhost:4000` (bridged directly through the USB cable via `adb reverse tcp:4000 tcp:4000`).
  3. **Physical Device over Wi-Fi / LAN**: Falls back to `http://${HOST_LAN_IP}:4000` if the device is not on USB.

### B. Production Release Mode (`APP_ENV === 'production'` or Release APK)
- **Strict Cloud Target**: Exported APKs, EAS builds, and production releases must **always** connect directly to the **Render Cloud Backend**:
  - `API_BASE_URL`: `https://websocket-chat-app-docker.onrender.com/api`
  - `SOCKET_SERVER_URL`: `https://websocket-chat-app-docker.onrender.com`
- **Zero Local Footprint**: A production build must never contain `localhost`, `10.0.2.2`, or internal LAN IPs in its endpoint array.

---

## 2. Mandatory ADB Reverse Setup for Multi-Device Testing

Whenever testing across physical Android devices or emulators:

1. **One-Command Automated Reverse**:
   Run the multi-device script to automatically reverse both `tcp:4000` (Backend) and `tcp:8081` (Metro) across **all** attached devices:
   ```bash
   npm run reverse:devices
   ```
2. **Continuous Background Watch Mode**:
   When testing with devices frequently unplugged or replugged:
   ```bash
   npm run reverse:watch
   ```
3. **Combined Dev Startup**:
   Start the dev environment with automatic multi-device port reversal:
   ```bash
   npm run dev
   ```
4. **Verify Port Forwarding**:
   ```bash
   adb -s <deviceId> reverse --list
   # Must show both:
   # host-xx tcp:8081 tcp:8081
   # host-xx tcp:4000 tcp:4000
   ```
4. **Verify Backend Reachability from the Phone**:
   ```bash
   adb -s <deviceId> shell curl -I http://localhost:4000/health
   # Expected: HTTP/1.1 200 OK
   ```

---

## 3. Media URL Interoperability Across Emulator and Device

Because images uploaded from an emulator may have `http://10.0.2.2:4000` recorded in the database, `src/utils/mediaUtils.ts` must rewrite `http://10.0.2.2:4000` to `http://localhost:4000` on physical devices so that attachments sent from the emulator render seamlessly on the physical phone over USB debugging.

