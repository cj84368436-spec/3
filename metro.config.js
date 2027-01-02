const {getDefaultConfig} = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const fallback = config.resolver.resolveRequest;
// Expo Camera initializes its CDN-backed scanner even without scan callbacks.
// Keep the native camera and web capture, but omit the unused web-only worker.
config.resolver.resolveRequest = (context, name, platform) => {
  const origin = context.originModulePath.replaceAll('\\', '/');
  if (platform === 'web' && name === './web/useWebQRScanner' &&
      origin.endsWith('/expo-camera/build/ExpoCamera.web.js')) {
    return {type:'sourceFile', filePath:require.resolve('./camera-no-scan.js')};
  }
  return (fallback || context.resolveRequest)(context, name, platform);
};
module.exports = config;
