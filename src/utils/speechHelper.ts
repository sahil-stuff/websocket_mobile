/**
 * Safe Speech Helper for Voice Guidance
 * Catches missing native module gracefully to prevent runtime crashes
 */
let SpeechModule: any = null;

try {
  SpeechModule = require('expo-speech');
} catch (e) {
  // Gracefully fallback when native module not linked
}

export const speakText = (text: string) => {
  if (!text || !SpeechModule) return;
  try {
    if (typeof SpeechModule.stop === 'function') {
      SpeechModule.stop();
    }
    if (typeof SpeechModule.speak === 'function') {
      SpeechModule.speak(text, {
        language: 'en-US',
        pitch: 1.0,
        rate: 0.95,
      });
    }
  } catch (e) {
    console.warn('[SpeechHelper] Could not speak text:', e);
  }
};

export const stopSpeech = () => {
  if (SpeechModule && typeof SpeechModule.stop === 'function') {
    try {
      SpeechModule.stop();
    } catch (e) {}
  }
};

export const isSpeechAvailable = (): boolean => {
  return !!SpeechModule;
};
