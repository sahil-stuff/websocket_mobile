#!/bin/bash
# Force the Android SDK paths to the correct location
export ANDROID_HOME=/home/shahid/Android/Sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools
export PATH=$PATH:$ANDROID_HOME/emulator
export PATH=$PATH:$ANDROID_HOME/tools
export PATH=$PATH:$ANDROID_HOME/tools/bin

echo "✅ ANDROID_HOME manually set to: $ANDROID_HOME"
echo "🚀 Recompiling the native Android app..."

# Clean the Expo cache and start the Android build
npx expo start --clear &
sleep 3
npm run android
