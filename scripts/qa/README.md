# Dual-Device QA Suite

Automated dual-device UI, real-time WebSocket/WebRTC, and ADB performance/stability verification suite for `com.websocket.app`.

## 1. Prerequisites

- **Node.js** `>= 18`
- **Android Debug Bridge (`adb`)** in `PATH` with two devices/emulators connected and `com.websocket.app` installed on both.
- **Maestro CLI** (free & open-source)

### Install Maestro CLI

```bash
curl -Ls "https://get.maestro.mobile.dev" | bash
export PATH="$PATH:$HOME/.maestro/bin"
maestro --version
```

## 2. Running the Full Dual-Device QA Suite

### Dry Run (Print Execution Plan Only)

```bash
node scripts/qa/run-dual-device-qa.mjs \
  --deviceA 897f17df \
  --deviceB emulator-5554 \
  --suite all \
  --dry-run
```

### Run Full Suite (`core` + `perf`)

```bash
node scripts/qa/run-dual-device-qa.mjs \
  --deviceA 897f17df \
  --deviceB emulator-5554 \
  --suite all \
  --baseUrl https://websocket-chat-app-docker.onrender.com
```

### Run with 10-Minute Soak Stability Test

```bash
node scripts/qa/run-dual-device-qa.mjs \
  --deviceA 897f17df \
  --deviceB emulator-5554 \
  --suite all \
  --soak
```

### Run ADB Performance & Stability Standalone

```bash
node scripts/qa/adb-perf-stability.mjs \
  --device 897f17df \
  --runs 5 \
  --net-drop \
  --out test-results/qa/perf-897f17df.json
```

### Run Individual Maestro Flows

```bash
maestro --device 897f17df test \
  -e EMAIL=host@example.com \
  -e PASSWORD=YourPassword \
  maestro/flows/06a_meeting_host.yaml
```

## 3. Outputs

All generated reports and logcat captures are written to `test-results/qa/` (git-ignored):

- `test-results/qa/DUAL_DEVICE_QA_REPORT.md`
- `test-results/qa/DUAL_DEVICE_QA_REPORT.json`
- `test-results/qa/logcat-<device>.log`
