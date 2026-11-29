const BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000';

export type LatLng = { lat: number; lng: number };
export type MediaKind = 'audio' | 'voice' | 'camera' | 'image' | 'video' | 'screen';
export type Mode = 'nearby' | 'followers';
export type Person = { id: string; name: string };

export type MomentCard = {
  id: string;
  title: string;
  mode: Mode;
  media: MediaKind;
  status: 'live' | 'ended';
  broadcaster: { id: string | null; name: string; anonymous: boolean };
  distance: string | null;
  participantCount: number;
  startedAt: string;
};
export type HostMoment = MomentCard & { radiusM: number | null; anonymous: boolean; lastSeenAt: string; endedAt: string | null };
export type LiveKitAccess = { url: string; token: string };

export type IncomingRequest = { id: string; status: string; moment: { id: string; title: string }; from: Person; createdAt: string };
export type OutgoingRequest = { id: string; status: 'sent' | 'accepted'; moment: { id: string; title: string }; to: { id: string | null; name: string }; createdAt: string };

export type NewMoment =
  | { mode: 'nearby'; title: string; media: MediaKind; radiusM: number; anonymous: boolean; location: LatLng }
  | { mode: 'followers'; title: string; media: MediaKind };

export class ApiError extends Error {}

async function call<T>(userId: string | null, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(userId ? { 'x-user-id': userId } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}

export const api = (userId: string | null) => ({
  devSignUp: (name: string) => call<Person>(null, 'POST', '/dev/users', { name }),

  startMoment: (body: NewMoment) => call<{ moment: HostMoment; livekit: LiveKitAccess }>(userId, 'POST', '/moments', body),
  myLiveMoment: () => call<{ moment: HostMoment | null }>(userId, 'GET', '/moments/live'),
  hostToken: (id: string) => call<{ livekit: LiveKitAccess }>(userId, 'POST', `/moments/${id}/host-token`),
  heartbeat: (id: string, location?: LatLng) => call<HostMoment>(userId, 'POST', `/moments/${id}/heartbeat`, { location }),
  switchMedia: (id: string, media: MediaKind) => call<HostMoment>(userId, 'PATCH', `/moments/${id}`, { media }),
  endMoment: (id: string) => call<HostMoment>(userId, 'POST', `/moments/${id}/end`),

  discover: (at: LatLng) => call<{ nearby: MomentCard[]; following: MomentCard[] }>(userId, 'GET', `/moments/discover?lat=${at.lat}&lng=${at.lng}`),
  join: (id: string, location?: LatLng) =>
    call<{ moment: MomentCard; you: { alias: string }; livekit: LiveKitAccess; alreadyFollowing: boolean }>(userId, 'POST', `/moments/${id}/join`, { location }),
  connect: (id: string) => call<OutgoingRequest>(userId, 'POST', `/moments/${id}/connect`),

  incoming: () => call<{ requests: IncomingRequest[] }>(userId, 'GET', '/connections/incoming'),
  outgoing: () => call<{ requests: OutgoingRequest[] }>(userId, 'GET', '/connections/outgoing'),
  accept: (id: string) => call<IncomingRequest>(userId, 'POST', `/connections/${id}/accept`),
  ignore: (id: string) => call<IncomingRequest>(userId, 'POST', `/connections/${id}/ignore`),
  followers: () => call<{ people: Person[] }>(userId, 'GET', '/me/followers'),
  following: () => call<{ people: Person[] }>(userId, 'GET', '/me/following'),
  removeFollower: (id: string) => call<void>(userId, 'DELETE', `/me/followers/${id}`),
  unfollow: (id: string) => call<void>(userId, 'DELETE', `/me/following/${id}`),
});

export type Api = ReturnType<typeof api>;
