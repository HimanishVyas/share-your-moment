const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Web preview: the React Native LiveKit SDK is native-only, so on web we point it
// at a tiny shim over LiveKit's web SDK. Android/iOS are unaffected.
const shim = path.join(__dirname, 'src/lib/web/livekit.web-shim.js');
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) => {
  if (platform === 'web' && name === '@livekit/react-native') return { type: 'sourceFile', filePath: shim };
  return (resolve ?? ctx.resolveRequest)(ctx, name, platform);
};

module.exports = config;
