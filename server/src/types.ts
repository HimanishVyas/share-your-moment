export type LatLng = { lat: number; lng: number };

export type User = {
  id: string;
  name: string;
};

/** What the broadcaster is sharing right now. One Moment can move between these. */
export type MediaKind = 'audio' | 'voice' | 'camera' | 'image' | 'video' | 'screen';

export type MomentMode = 'nearby' | 'followers';

export type Moment = {
  id: string;
  broadcasterId: string;
  title: string;
  mode: MomentMode;
  /** Nearby mode only. */
  radiusM: number | null;
  /** Hide the broadcaster's name and use a per-Moment alias instead. */
  anonymous: boolean;
  /** Random name shown for the broadcaster when anonymous. */
  alias: string;
  media: MediaKind;
  status: 'live' | 'ended';
  /**
   * Exact location, kept only while the Moment is live and only on the server.
   * Wiped when the Moment ends.
   */
  location: LatLng | null;
  startedAt: string;
  lastSeenAt: string;
  endedAt?: string;
  /**
   * userId -> random alias used as their LiveKit identity, so listeners are
   * anonymous to each other too. Also proves who really joined, which is the
   * only way to earn the right to send a connection request.
   */
  participants: Map<string, string>;
};

export type ConnectionRequest = {
  id: string;
  momentId: string;
  fromId: string;
  toId: string;
  status: 'pending' | 'accepted' | 'ignored';
  createdAt: string;
  decidedAt?: string;
};
