#!/usr/bin/env bash
# Free E2E Diagnostics & Telemetry Harness for WebSocket-Mobile (BLK-02 / Local Replica QA)
set -euo pipefail

PKG="com.websocket.app"
LOCAL_BASE="http://localhost:4001"
OUT_DIR="test-results/e2e"
mkdir -p "$OUT_DIR"

get_ngrok_url() {
  local json
  json=$(curl -sS --max-time 3 http://127.0.0.1:4040/api/tunnels 2>/dev/null || true)
  if [[ -z "$json" ]]; then
    echo ""
    return 0
  fi
  node -e '
    const data = JSON.parse(process.argv[1]);
    const httpsTunnel = (data.tunnels || []).find(t => String(t.public_url || "").startsWith("https://"));
    console.log(httpsTunnel ? httpsTunnel.public_url : "");
  ' "$json" 2>/dev/null || echo ""
}

detect_devices() {
  local devices
  devices=$(adb devices | awk 'NR>1 && $2=="device" {print $1}')
  EMU_SERIAL=$(echo "$devices" | grep '^emulator-' | head -n1 || true)
  PHYS_SERIAL=$(echo "$devices" | grep -v '^emulator-' | grep -v '^$' | head -n1 || true)
  echo "EMU_SERIAL=${EMU_SERIAL:-NONE}"
  echo "PHYS_SERIAL=${PHYS_SERIAL:-NONE}"
}

bench_endpoint() {
  local label="$1"
  local url="$2"
  local method="${3:-GET}"
  local token="${4:-}"
  local body="${5:-}"

  local args=(-sS -o /dev/null -w "%{http_code} %{time_total}" -H "ngrok-skip-browser-warning: true" -H "Content-Type: application/json")
  if [[ -n "$token" ]]; then
    args+=(-H "Authorization: Bearer $token")
  fi
  if [[ "$method" == "POST" ]]; then
    args+=(-X POST -d "$body")
  fi

  local res code time_s flag
  res=$(curl "${args[@]}" "$url" || echo "000 0.000")
  code=$(echo "$res" | awk '{print $1}')
  time_s=$(echo "$res" | awk '{print $2}')
  flag=$(awk -v t="$time_s" 'BEGIN { print (t+0 > 0.500) ? "SLOW (>500ms)" : "OK" }')
  printf "  %-10s %-55s -> HTTP %-3s %7ss [%s]\n" "$label" "$url" "$code" "$time_s" "$flag"
}

cmd_benchmark() {
  local ngrok_url
  ngrok_url=$(get_ngrok_url)
  echo "=== API Latency Benchmark ==="
  echo "Local Base : $LOCAL_BASE"
  echo "Ngrok Base : ${ngrok_url:-NOT_RUNNING}"

  local login_payload='{"email":"qa_phone1@local.test","password":"TestPass123!"}'
  local token=""
  token=$(curl -sS -X POST -H "Content-Type: application/json" -d "$login_payload" "$LOCAL_BASE/api/auth/login" \
    | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);console.log(j.token||j.accessToken||j.data?.accessToken||j.data?.token||"");}catch{}})' 2>/dev/null || true)

  for base in "$LOCAL_BASE" ${ngrok_url:+"$ngrok_url"}; do
    local tag="LOCAL"
    [[ "$base" == *"ngrok"* ]] && tag="NGROK"
    echo ""
    echo "--- Target: $tag ($base) ---"
    bench_endpoint "$tag" "$base/health"
    bench_endpoint "$tag" "$base/api/auth/login" "POST" "" "$login_payload"
    bench_endpoint "$tag" "$base/api/map/data?lat=28.6139&lng=77.2090" "GET" "$token"
    bench_endpoint "$tag" "$base/api/events/nearby?lat=28.6139&lng=77.2090" "GET" "$token"
    bench_endpoint "$tag" "$base/api/businesses" "GET" "$token"
    bench_endpoint "$tag" "$base/api/dating/discovery/feed" "GET" "$token"
  done
}

cmd_logcat() {
  local serial="$1"
  local label="${2:-session}"
  local out="$OUT_DIR/logcat_${serial}_${label}.txt"
  adb -s "$serial" logcat -d -v time | grep -E "ReactNativeJS|AndroidRuntime|FATAL|Unhandled|SocketClient|LeafletMapView|WebRTC|Axios" | tail -n 200 > "$out" || true
  echo "Saved filtered logcat to $out ($(wc -l < "$out") lines)"
}

cmd_gfxinfo() {
  local serial="$1"
  local pkg="${2:-$PKG}"
  local label="${3:-screen}"
  local out="$OUT_DIR/gfxinfo_${serial}_${label}.txt"
  adb -s "$serial" shell dumpsys gfxinfo "$pkg" framestats > "$out" 2>&1 || true
  echo "=== gfxinfo [$serial / $label] ==="
  grep -E "Total frames rendered:|Janky frames:|90th percentile:|95th percentile:|99th percentile:" "$out" || head -n 20 "$out"
}

cmd_capture() {
  local serial="$1"
  local label="${2:-snap}"
  local png="$OUT_DIR/screen_${serial}_${label}.png"
  local xml="$OUT_DIR/ui_${serial}_${label}.xml"
  adb -s "$serial" exec-out screencap -p > "$png"
  adb -s "$serial" shell uiautomator dump /sdcard/ui_dump.xml >/dev/null 2>&1 || true
  adb -s "$serial" pull /sdcard/ui_dump.xml "$xml" >/dev/null 2>&1 || true
  echo "Captured $png and $xml"
}

cmd_backend_logs() {
  docker logs websocket-backend-rs --tail 150 2>&1
}

cmd_geofix() {
  local emu="$1"
  local lng="$2"
  local lat="$3"
  adb -s "$emu" emu geo fix "$lng" "$lat"
  echo "Set GPS on $emu -> lng=$lng lat=$lat"
}

case "${1:-status}" in
  status)
    echo "NGROK_URL=$(get_ngrok_url)"
    detect_devices
    ;;
  benchmark)
    cmd_benchmark
    ;;
  logcat)
    cmd_logcat "${2:?serial required}" "${3:-session}"
    ;;
  gfxinfo)
    cmd_gfxinfo "${2:?serial required}" "${3:-$PKG}" "${4:-screen}"
    ;;
  capture)
    cmd_capture "${2:?serial required}" "${3:-snap}"
    ;;
  backend-logs)
    cmd_backend_logs
    ;;
  geofix)
    cmd_geofix "${2:?emu_serial required}" "${3:?lng required}" "${4:?lat required}"
    ;;
  *)
    echo "Usage: $0 {status|benchmark|logcat <serial> [label]|gfxinfo <serial> [pkg] [label]|capture <serial> [label]|backend-logs|geofix <emu> <lng> <lat>}"
    exit 1
    ;;
esac
