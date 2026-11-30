export const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000';

export type LatLng = { lat: number; lng: number };
export type MediaKind = 'audio' | 'voice' | 'camera' | 'image' | 'video' | 'screen' | 'radio';
export type RadioProvider = 'youtube' | 'spotify' | 'file';

/** What a Moment's radio is playing. positionMs is "now" as of when it was received. */
export type NowPlaying = {
  provider: RadioProvider;
  ref: string;
  title: string;
  author: string | null;
  thumb: string | null;
  link: string | null;
  url: string | null;
  positionMs: number;
  playing: boolean;
};
export type Mode = 'nearby' | 'followers';
export type Person = { id: string; name: string; handle: string | null; avatarHue: number };

export type Profile = Person & {
  bio: string;
  followers: number;
  following: number;
  moments: number;
  /** Own profile only. */
  archive?: number;
  /** Someone else's profile only. */
  youFollow?: boolean;
  followsYou?: boolean;
  live?: MomentCard | null;
};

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
  nowPlaying: NowPlaying | null;
};
export type HostMoment = MomentCard & { radiusM: number | null; anonymous: boolean; lastSeenAt: string; endedAt: string | null };
export type LiveKitAccess = { url: string; token: string };
export type Photo = { id: string; url: string; createdAt: string; kept?: boolean };

export type ArchiveItem = {
  id: string;
  kind: 'photo' | 'summary';
  url: string | null;
  moment: { title: string; mode: Mode; startedAt: string };
  durationS: number;
  peakListeners: number;
  reactions: number;
  createdAt: string;
  expiresAt: string;
  daysLeft: number;
};

export type IncomingRequest = { id: string; status: string; moment: { id: string; title: string }; from: Person; createdAt: string };
export type OutgoingRequest = { id: string; status: 'sent' | 'accepted'; moment: { id: string; title: string }; to: { id: string | null; name: string; handle?: string | null; avatarHue?: number }; createdAt: string };

export type NewMoment =
  | { mode: 'nearby'; title: string; media: MediaKind; radiusM: number; anonymous: boolean; location: LatLng }
  | { mode: 'followers'; title: string; media: MediaKind };

export type Stats = { peakListeners?: number; reactions?: number };

/** A picked image or audio file. On web it also carries the File. */
export type PickedImage = { uri: string; mimeType?: string | null; fileName?: string | null; file?: Blob };

export class ApiError extends Error {}

/** Absolute URL for a server-relative path such as a photo URL. */
export const fileUrl = (path: string) => (path.startsWith('http') ? path : API_BASE + path);

async function call<T>(userId: string | null, method: string, path: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await fetch(API_BASE + path, {
    method,
    headers: { ...(isForm ? {} : { 'content-type': 'application/json' }), ...(userId ? { 'x-user-id': userId } : {}) },
    body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}

function fileForm(field: string, f: PickedImage, fallbackName: string, fallbackType: string, extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  if (f.file) {
    form.append(field, f.file, f.fileName ?? fallbackName);
  } else {
    // React Native's FormData takes a { uri, name, type } object for files.
    form.append(field, { uri: f.uri, name: f.fileName ?? fallbackName, type: f.mimeType ?? fallbackType } as unknown as Blob);
  }
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return form;
}

export const api = (userId: string | null) => ({
  devSignUp: (name: string) => call<Person>(null, 'POST', '/dev/users', { name }),
  devAccounts: () => call<{ people: Person[] }>(null, 'GET', '/dev/users'),

  me: () => call<Profile>(userId, 'GET', '/me'),
  updateMe: (body: { name?: string; bio?: string; handle?: string; avatarHue?: number }) => call<Profile>(userId, 'PATCH', '/me', body),
  profile: (id: string) => call<Profile>(userId, 'GET', `/members/${id}`),

  startMoment: (body: NewMoment) => call<{ moment: HostMoment; livekit: LiveKitAccess }>(userId, 'POST', '/moments', body),
  myLiveMoment: () => call<{ moment: HostMoment | null }>(userId, 'GET', '/moments/live'),
  hostToken: (id: string) => call<{ livekit: LiveKitAccess }>(userId, 'POST', `/moments/${id}/host-token`),
  heartbeat: (id: string, location?: LatLng, stats?: Stats) => call<HostMoment>(userId, 'POST', `/moments/${id}/heartbeat`, { location, ...stats }),
  switchMedia: (id: string, media: MediaKind) => call<HostMoment>(userId, 'PATCH', `/moments/${id}`, { media }),
  endMoment: (id: string, body: Stats & { keepSummary?: boolean } = {}) => call<HostMoment>(userId, 'POST', `/moments/${id}/end`, body),

  photos: (id: string) => call<{ photos: Photo[] }>(userId, 'GET', `/moments/${id}/photos`),
  sharePhoto: (id: string, img: PickedImage) => call<Photo>(userId, 'POST', `/moments/${id}/photos`, fileForm('photo', img, 'photo.jpg', 'image/jpeg')),
  keepPhoto: (id: string, photoId: string, keep: boolean) => call<Photo>(userId, keep ? 'POST' : 'DELETE', `/moments/${id}/photos/${photoId}/keep`),

  setNowPlaying: (id: string, body: { provider: RadioProvider; link?: string; trackId?: string; positionMs?: number; playing?: boolean }) =>
    call<{ nowPlaying: NowPlaying }>(userId, 'PUT', `/moments/${id}/now-playing`, body),
  stopRadio: (id: string) => call<{ nowPlaying: null }>(userId, 'DELETE', `/moments/${id}/now-playing`),
  uploadTrack: (id: string, file: PickedImage) =>
    call<{ id: string; title: string; url: string }>(userId, 'POST', `/moments/${id}/tracks`, fileForm('audio', file, 'music.mp3', 'audio/mpeg', { ownRights: 'true' })),

  archive: () => call<{ items: ArchiveItem[]; retentionDays: number }>(userId, 'GET', '/me/archive'),
  deleteArchiveItem: (id: string) => call<void>(userId, 'DELETE', `/me/archive/${id}`),

  discover: (at: LatLng) => call<{ nearby: MomentCard[]; following: MomentCard[] }>(userId, 'GET', `/moments/discover?lat=${at.lat}&lng=${at.lng}`),
  join: (id: string, location?: LatLng) =>
    call<{ moment: MomentCard; you: { alias: string }; livekit: LiveKitAccess; alreadyFollowing: boolean; photos: Photo[] }>(userId, 'POST', `/moments/${id}/join`, { location }),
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
