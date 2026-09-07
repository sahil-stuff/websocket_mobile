const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Exclude heavy build and cache directories from Metro file watcher to prevent EMFILE open file limit errors
config.resolver.blockList = [
  /.*\/android\/.*/,
  /.*\/ios\/.*/,
  /.*\/\.expo\/.*/,
  /.*\/web-build\/.*/,
  /.*\/\.git\/.*/,
];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'react-native-maps') {
    return {
      filePath: path.resolve(__dirname, 'mocks/react-native-maps.js'),
      type: 'sourceFile',
    };
  }
  
  // expo-camera also crashes on web sometimes without proper aliasing depending on version, let's mock it if it breaks
  if (platform === 'web' && moduleName === 'expo-camera') {
     return {
      filePath: path.resolve(__dirname, 'mocks/expo-camera.js'),
      type: 'sourceFile',
    };
  }
  
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
