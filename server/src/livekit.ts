import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

/**
 * Everything the app needs to talk to LiveKit. LiveKit is the SFU that carries
 * the live audio/video; our server only decides who may join and hands out
 * short-lived tokens.
 *
 * NO RECORDINGS: this server never calls LiveKit Egress, and tokens never carry
 * the roomRecord grant. That is how "Moments disappear" is enforced.
 */
export interface Media {
  url: string;
  token(opts: { room: string; identity: string; name: string; canPublish: boolean }): Promise<string>;
  /** Kick everyone out and close the room when a Moment ends. */
  closeRoom(room: string): Promise<void>;
}

export function livekit(env: { url: string; apiKey: string; apiSecret: string }): Media {
  const rooms = new RoomServiceClient(env.url.replace(/^ws/, 'http'), env.apiKey, env.apiSecret);
  return {
    url: env.url,
    async token({ room, identity, name, canPublish }) {
      const at = new AccessToken(env.apiKey, env.apiSecret, { identity, name, ttl: '2h' });
      at.addGrant({
        room,
        roomJoin: true,
        canSubscribe: true,
        canPublish,
        // Listeners can still send reactions over the data channel.
        canPublishData: true,
        roomRecord: false,
      });
      return at.toJwt();
    },
    async closeRoom(room) {
      try {
        await rooms.deleteRoom(room);
      } catch {
        // Room may never have been created (nobody connected). Fine.
      }
    },
  };
}
