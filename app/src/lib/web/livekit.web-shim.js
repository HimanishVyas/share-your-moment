/**
 * Web preview only. On web, `@livekit/react-native` is swapped for this file
 * (see metro.config.js), which maps the same API onto LiveKit's web SDK.
 * Phones use the real native module.
 */
import { createElement } from 'react';
import { LiveKitRoom as WebLiveKitRoom } from '@livekit/components-react';

export { useDataChannel, useLocalParticipant, useRemoteParticipants, useTracks, VideoTrack, isTrackReference } from '@livekit/components-react';

/** The web room renders a <div>; make it fill the screen like the native one. */
export function LiveKitRoom(props) {
  return createElement(WebLiveKitRoom, { ...props, style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%', ...props.style } });
}

export function registerGlobals() {}
export const AudioSession = { startAudioSession: async () => {}, stopAudioSession: async () => {} };
