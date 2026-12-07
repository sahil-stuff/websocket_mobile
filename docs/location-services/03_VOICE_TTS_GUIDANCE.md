# Module 03: Voice TTS Guidance System

## 🛠️ Module Overview
- **Primary Source Code**: [speechHelper.ts](file:///home/shahid/projects/WebSocket-Mobile/src/utils/speechHelper.ts), [index.tsx](file:///home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/index.tsx)
- **Assigned Expert**: Mobile Platform Specialist
- **Native Dependency**: `expo-speech` (SDK 51 v12.0.2).

---

## ⚙️ Architecture & Exception Shielding

To prevent native module missing crashes (`Uncaught Error: Cannot find native module 'ExpoSpeech'`), all calls to `expo-speech` are isolated in `speechHelper.ts`:

```typescript
let SpeechModule: any = null;

try {
  SpeechModule = require('expo-speech');
} catch (e) {
  console.warn('[SpeechHelper] Native module ExpoSpeech not linked in active binary build.');
}

export const speakText = (text: string) => {
  if (!text || !SpeechModule) return;
  try {
    if (typeof SpeechModule.stop === 'function') SpeechModule.stop();
    if (typeof SpeechModule.speak === 'function') {
      SpeechModule.speak(text, { language: 'en-US', pitch: 1.0, rate: 0.95 });
    }
  } catch (e) {}
};
```

---

## 🔊 UI Voice Control Components

- **Mute / Unmute Toggle Button**:
  - Located on the navigation HUD.
  - Toggles `isVoiceMuted` state, calling `stopSpeech()` when muted and speaking current maneuver instruction when unmuted.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Startup Crash Protection** | App launches without error even if native module is unlinked | PASS |
| **Audio Speech Execution** | Speaks maneuver text clearly on speech-enabled builds | PASS |
| **Mute Control** | Stops active audio speech immediately when muted | PASS |
| **Maneuver Trigger** | Speaks automatically when step index changes | PASS |
