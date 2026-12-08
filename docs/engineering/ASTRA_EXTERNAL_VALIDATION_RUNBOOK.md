# ASTRA External & Hardware Validation Runbook

Executable procedures for the three remaining external/hardware production gates (`P1-REL`, `P1.09`, `P5`).

---

## 1. Physical Android Device Testing & 60fps / Battery Profiling

### Prerequisites
- Connect a physical Android device via USB with **USB Debugging** enabled.
- Verify single-device detection and reverse both Metro (`8081`) and local backend (`4000`):
```bash
adb devices -l
adb reverse tcp:8081 tcp:8081
adb reverse tcp:4000 tcp:4000
```

### Step 1A — P1-DATA 10-Cycle & P0-MSG / P0-CALL / P1-REL On-Device Verification
```bash
# 1. Start local backend & Metro in separate terminals
cd /home/shahid/projects/WebSocket && npm start
cd /home/shahid/projects/WebSocket-Mobile && npx expo start --dev-client

# 2. Launch P1-DATA 10-cycle native SQLite validation
adb shell am start -W -a android.intent.action.VIEW -d "websocketmobile://p1-data-verify"
adb shell "run-as com.websocket.app cat files/p1_data_device_validation.json"

# 3. Launch P0-MSG (pre-kill + restart), P0-CALL, and P1-REL soak
adb shell am start -W -a android.intent.action.VIEW -d "websocketmobile://p1-data-verify?suite=astra&mode=seed"
adb shell am force-stop com.websocket.app
adb shell am start -W -a android.intent.action.VIEW -d "websocketmobile://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
sleep 8
adb shell am start -W -a android.intent.action.VIEW -d "websocketmobile://p1-data-verify?suite=astra&mode=verify-restart"
adb shell "run-as com.websocket.app cat files/astra_device_validation.json"
```

### Step 1B — 60fps Frame Timing & Battery Drain Profiling (Alive Map)
```bash
# Reset gfxinfo stats, pan/zoom Alive Map for 60s, then capture frame histogram
adb shell dumpsys gfxinfo com.websocket.app reset
# (Interact with /(tabs)/location for 60 seconds)
adb shell dumpsys gfxinfo com.websocket.app framestats | head -n 60
# Verify 90th/95th percentile frame time <= 16.67ms (60fps target)

# Battery drain snapshot
adb shell dumpsys batterystats --reset
# (Run 15-minute background/foreground location soak)
adb shell dumpsys batterystats com.websocket.app | grep -E "Estimated power use|Wake lock|Wifi|GPS"
```

---

## 2. Live Playwright E2E Validation (`P5`)

### Prerequisites
Start the backend and web client (or Expo Web on `:8082`):
```bash
# Terminal 1: Backend
cd /home/shahid/projects/WebSocket && PORT=4000 npm start

# Terminal 2: Mobile Expo Web on port 8082 (matching playwright.config.js)
cd /home/shahid/projects/WebSocket-Mobile && npx expo start --web --port 8082

# Terminal 3: Run Playwright E2E suite
cd /home/shahid/projects/WebSocket-Mobile && npx playwright test tests/e2e/alive-map.spec.js
```

---

## 3. Staging MongoDB Replica-Set Rehearsal (`P1.09` — `aliveMapV2.js`)

### Prerequisites
- Obtain staging `MONGODB_URI` pointing to a staging replica set (never run un-rehearsed against production).
- Take a pre-migration `mongodump` snapshot.

### Execution & Verification
```bash
cd /home/shahid/projects/WebSocket
MONGODB_URI="<STAGING_REPLICA_SET_URI>" node -e '
const mongoose = require("mongoose");
const { migrateAliveMapV2 } = require("./src/migrations/aliveMapV2");
(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const r1 = await migrateAliveMapV2({ batchSize: 500 });
  console.log("Pass 1:", r1);
  // Idempotency check (re-run must be safe and produce 0 errors)
  const r2 = await migrateAliveMapV2({ batchSize: 500 });
  console.log("Pass 2 (idempotent):", r2);
  await mongoose.disconnect();
})();
'
```
- Verify `LocationCurrent` count, `2dsphere` index status (`db.locationcurrents.getIndexes()`), and `MapOutbox` TTL index on staging.

