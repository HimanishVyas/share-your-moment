/**
 * Web preview only. On web, `@livekit/react-native` is swapped for this file
 * (see metro.config.js), which maps the same API onto LiveKit's web SDK.
 * Phones use the real native module.
 */
export { LiveKitRoom, useDataChannel, useLocalParticipant, useRemoteParticipants, useTracks, VideoTrack, isTrackReference } from '@livekit/components-react';
export function registerGlobals() {}
export const AudioSession = { startAudioSession: async () => {}, stopAudioSession: async () => {} };
