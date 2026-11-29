import { randomBytes } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { distanceBucket, haversine } from './geo.js';
import type { Media } from './livekit.js';
import { MemoryStore } from './store.js';
import type { ConnectionRequest, Moment, User } from './types.js';

/** A Moment drops out of discovery if the broadcaster's app stops checking in for this long. */
export const STALE_AFTER_MS = 2 * 60_000;
/** ...and is ended for good after this long. */
export const AUTO_END_AFTER_MS = 10 * 60_000;
/** Participants may still send a connection request this long after a Moment ends. */
export const CONNECT_WINDOW_MS = 30 * 60_000;

export interface AppDeps {
  media: Media;
  store?: MemoryStore;
  now?: () => Date;
  /** Enables POST /dev/users and x-user-id auth. Never turn on in production. */
  devAuth?: boolean;
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const mediaKind = z.enum(['audio', 'voice', 'camera', 'image', 'video', 'screen']);

const newMoment = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('nearby'),
    title: z.string().trim().min(1).max(80),
    media: mediaKind.default('audio'),
    radiusM: z.number().int().min(50).max(5000),
    anonymous: z.boolean().default(true),
    location: latLng,
  }),
  z.object({
    mode: z.literal('followers'),
    title: z.string().trim().min(1).max(80),
    media: mediaKind.default('audio'),
  }),
]);

const discoverQuery = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

const ADJECTIVES = ['Quiet', 'Golden', 'Wandering', 'Misty', 'Sunny', 'Gentle', 'Starry', 'Breezy', 'Velvet', 'Amber'];
const NOUNS = ['Sparrow', 'Lotus', 'River', 'Monsoon', 'Peacock', 'Banyan', 'Firefly', 'Comet', 'Tide', 'Koel'];
function randomAlias(): string {
  const b = randomBytes(3);
  return `${ADJECTIVES[b[0]! % ADJECTIVES.length]} ${NOUNS[b[1]! % NOUNS.length]} ${(b[2]! % 90) + 10}`;
}

export function createApp(deps: AppDeps) {
  const store = deps.store ?? new MemoryStore();
  const now = deps.now ?? (() => new Date());
  const t = () => now().getTime();
  const app = express();
  app.use(express.json({ limit: '50kb' }));

  /**
   * DEV-ONLY auth: the caller says who they are in the x-user-id header.
   * Replace with real sign-in (phone OTP / Apple / Google) before any pilot.
   */
  const auth = (req: Request): User => {
    if (!deps.devAuth) throw new HttpError(501, 'Real sign-in is not built yet');
    const id = req.header('x-user-id');
    const user = id ? store.users.get(id) : undefined;
    if (!user) throw new HttpError(401, 'Unknown user. Send x-user-id.');
    return user;
  };

  const end = (m: Moment) => {
    if (m.status === 'ended') return;
    m.status = 'ended';
    m.endedAt = now().toISOString();
    // Keep only minimal technical/safety metadata. The location is gone for good.
    m.location = null;
    void deps.media.closeRoom(m.id);
  };

  /** End Moments whose broadcaster vanished (app killed, phone died). */
  const sweep = () => {
    for (const m of store.moments.values()) {
      if (m.status === 'live' && t() - new Date(m.lastSeenAt).getTime() > AUTO_END_AFTER_MS) end(m);
    }
  };

  const isFresh = (m: Moment) => m.status === 'live' && t() - new Date(m.lastSeenAt).getTime() <= STALE_AFTER_MS;

  const getMoment = (id: string): Moment => {
    const m = store.moments.get(id);
    if (!m) throw new HttpError(404, 'Moment not found');
    return m;
  };

  const ownMoment = (req: Request): { me: User; m: Moment } => {
    const me = auth(req);
    const m = getMoment(req.params.id as string);
    if (m.broadcasterId !== me.id) throw new HttpError(403, 'Not your Moment');
    return { me, m };
  };

  /** What anyone else may see about a Moment. Never the exact location, never the real name when anonymous. */
  const publicView = (m: Moment, viewer?: { at?: { lat: number; lng: number } }) => {
    const host = store.users.get(m.broadcasterId)!;
    return {
      id: m.id,
      title: m.title,
      mode: m.mode,
      media: m.media,
      status: m.status,
      broadcaster: m.anonymous ? { id: null, name: m.alias, anonymous: true } : { id: host.id, name: host.name, anonymous: false },
      distance: viewer?.at && m.location ? distanceBucket(haversine(viewer.at, m.location)) : null,
      participantCount: m.participants.size,
      startedAt: m.startedAt,
    };
  };

  const hostView = (m: Moment) => ({
    ...publicView(m),
    radiusM: m.radiusM,
    anonymous: m.anonymous,
    lastSeenAt: m.lastSeenAt,
    endedAt: m.endedAt ?? null,
  });

  /** Why `user` may not join `m`, or null if they may. */
  const joinBlocker = (user: User, m: Moment, at?: { lat: number; lng: number }): string | null => {
    if (!isFresh(m)) return 'This Moment has ended';
    if (m.broadcasterId === user.id) return 'You are the broadcaster';
    if (m.mode === 'followers') return store.follows(user.id, m.broadcasterId) ? null : 'This Moment is open to followers only';
    if (!at || !m.location) return 'Share your location to join a nearby Moment';
    return haversine(at, m.location) <= m.radiusM! ? null : 'You are outside this Moment’s radius';
  };

  const hostToken = async (me: User, m: Moment) =>
    deps.media.token({ room: m.id, identity: `host-${m.id}`, name: m.anonymous ? m.alias : me.name, canPublish: true });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (deps.devAuth) {
    app.post('/dev/users', (req, res) => {
      const body = z.object({ name: z.string().trim().min(1).max(60) }).parse(req.body);
      const user: User = { id: store.id(), name: body.name };
      store.users.set(user.id, user);
      res.status(201).json(user);
    });
  }

  app.get('/me', (req, res) => {
    const me = auth(req);
    res.json({ ...me, followers: store.followersOf(me.id).length, following: store.following.get(me.id)?.size ?? 0 });
  });

  // ---- Start a Moment -------------------------------------------------------

  app.post('/moments', async (req, res) => {
    const me = auth(req);
    const body = newMoment.parse(req.body);
    sweep();
    const live = [...store.moments.values()].find((m) => m.broadcasterId === me.id && m.status === 'live');
    if (live) throw new HttpError(409, 'You already have a live Moment. End it first.');

    const stamp = now().toISOString();
    const m: Moment = {
      id: store.id(),
      broadcasterId: me.id,
      title: body.title,
      mode: body.mode,
      media: body.media,
      radiusM: body.mode === 'nearby' ? body.radiusM : null,
      // Followers already know who you are, so a followers Moment is never anonymous.
      anonymous: body.mode === 'nearby' ? body.anonymous : false,
      alias: randomAlias(),
      location: body.mode === 'nearby' ? body.location : null,
      status: 'live',
      startedAt: stamp,
      lastSeenAt: stamp,
      participants: new Map(),
    };
    store.moments.set(m.id, m);
    res.status(201).json({ moment: hostView(m), livekit: { url: deps.media.url, token: await hostToken(me, m) } });
  });

  app.get('/moments/live', (req, res) => {
    const me = auth(req);
    sweep();
    const m = [...store.moments.values()].find((x) => x.broadcasterId === me.id && x.status === 'live');
    res.json({ moment: m ? hostView(m) : null });
  });

  app.post('/moments/:id/host-token', async (req, res) => {
    const { me, m } = ownMoment(req);
    if (m.status !== 'live') throw new HttpError(409, 'Moment has ended');
    res.json({ livekit: { url: deps.media.url, token: await hostToken(me, m) } });
  });

  /** Broadcaster's app calls this every ~30 s. Location may change (e.g. on a train). */
  app.post('/moments/:id/heartbeat', (req, res) => {
    const { m } = ownMoment(req);
    const body = z.object({ location: latLng.optional() }).parse(req.body ?? {});
    if (m.status !== 'live') throw new HttpError(409, 'Moment has ended');
    m.lastSeenAt = now().toISOString();
    if (body.location && m.mode === 'nearby') m.location = body.location;
    res.json(hostView(m));
  });

  /** Switch what is being shared without ending the Moment. */
  app.patch('/moments/:id', (req, res) => {
    const { m } = ownMoment(req);
    const body = z.object({ media: mediaKind.optional(), title: z.string().trim().min(1).max(80).optional() }).parse(req.body);
    if (m.status !== 'live') throw new HttpError(409, 'Moment has ended');
    if (body.media) m.media = body.media;
    if (body.title) m.title = body.title;
    m.lastSeenAt = now().toISOString();
    res.json(hostView(m));
  });

  app.post('/moments/:id/end', (req, res) => {
    const { m } = ownMoment(req);
    end(m);
    res.json(hostView(m));
  });

  // ---- Discover and join ----------------------------------------------------

  app.get('/moments/discover', (req, res) => {
    const me = auth(req);
    const at = discoverQuery.parse(req.query);
    sweep();
    const fresh = [...store.moments.values()].filter((m) => isFresh(m) && m.broadcasterId !== me.id);
    const nearby = fresh.filter((m) => m.mode === 'nearby' && joinBlocker(me, m, at) === null);
    const following = fresh.filter((m) => m.mode === 'followers' && store.follows(me.id, m.broadcasterId));
    res.json({
      nearby: nearby.map((m) => publicView(m, { at })),
      following: following.map((m) => publicView(m)),
    });
  });

  /** Join without following. Location is re-checked here, not trusted from discovery. */
  app.post('/moments/:id/join', async (req, res) => {
    const me = auth(req);
    const m = getMoment(req.params.id as string);
    const body = z.object({ location: latLng.optional() }).parse(req.body ?? {});
    const blocker = joinBlocker(me, m, body.location);
    if (blocker) throw new HttpError(m.status === 'live' ? 403 : 410, blocker);

    let alias = m.participants.get(me.id);
    if (!alias) {
      alias = randomAlias();
      m.participants.set(me.id, alias);
    }
    const token = await deps.media.token({ room: m.id, identity: `p-${randomBytes(6).toString('hex')}`, name: alias, canPublish: false });
    res.json({
      moment: publicView(m, { at: body.location }),
      you: { alias },
      livekit: { url: deps.media.url, token },
      alreadyFollowing: store.follows(me.id, m.broadcasterId),
    });
  });

  // ---- Connection requests --------------------------------------------------

  /**
   * A participant asks to connect with the broadcaster. The broadcaster sees the
   * requester's real name (they chose to reveal it). The requester still does not
   * learn an anonymous broadcaster's identity unless the request is accepted.
   */
  app.post('/moments/:id/connect', (req, res) => {
    const me = auth(req);
    const m = getMoment(req.params.id as string);
    if (!m.participants.has(me.id)) throw new HttpError(403, 'Join the Moment first');
    if (m.status === 'ended' && t() - new Date(m.endedAt!).getTime() > CONNECT_WINDOW_MS) throw new HttpError(410, 'Too late to connect from this Moment');
    if (store.follows(me.id, m.broadcasterId)) throw new HttpError(409, 'You already follow them');
    const dup = [...store.requests.values()].find((r) => r.fromId === me.id && r.toId === m.broadcasterId && r.status !== 'accepted');
    if (dup) throw new HttpError(409, 'Request already sent');

    const r: ConnectionRequest = { id: store.id(), momentId: m.id, fromId: me.id, toId: m.broadcasterId, status: 'pending', createdAt: now().toISOString() };
    store.requests.set(r.id, r);
    res.status(201).json(outgoingView(r));
  });

  /** "Ignored" is never shown to the sender: it just stays "sent". No rejection notices. */
  const outgoingView = (r: ConnectionRequest) => {
    const m = store.moments.get(r.momentId)!;
    const to = store.users.get(r.toId)!;
    const accepted = r.status === 'accepted';
    return {
      id: r.id,
      status: accepted ? 'accepted' : 'sent',
      moment: { id: m.id, title: m.title },
      to: accepted || !m.anonymous ? { id: to.id, name: to.name } : { id: null, name: m.alias },
      createdAt: r.createdAt,
    };
  };

  const incomingView = (r: ConnectionRequest) => {
    const m = store.moments.get(r.momentId)!;
    const from = store.users.get(r.fromId)!;
    return { id: r.id, status: r.status, moment: { id: m.id, title: m.title }, from: { id: from.id, name: from.name }, createdAt: r.createdAt };
  };

  app.get('/connections/incoming', (req, res) => {
    const me = auth(req);
    res.json({ requests: [...store.requests.values()].filter((r) => r.toId === me.id && r.status === 'pending').map(incomingView) });
  });

  app.get('/connections/outgoing', (req, res) => {
    const me = auth(req);
    res.json({ requests: [...store.requests.values()].filter((r) => r.fromId === me.id).map(outgoingView) });
  });

  const decide = (req: Request) => {
    const me = auth(req);
    const r = store.requests.get(req.params.id as string);
    if (!r) throw new HttpError(404, 'Request not found');
    if (r.toId !== me.id) throw new HttpError(403, 'Not your request');
    if (r.status !== 'pending') throw new HttpError(409, `Request is ${r.status}`);
    r.decidedAt = now().toISOString();
    return r;
  };

  app.post('/connections/:id/accept', (req, res) => {
    const r = decide(req);
    r.status = 'accepted';
    store.follow(r.fromId, r.toId);
    res.json(incomingView(r));
  });

  app.post('/connections/:id/ignore', (req, res) => {
    const r = decide(req);
    r.status = 'ignored';
    res.json(incomingView(r));
  });

  // ---- Followers ------------------------------------------------------------

  const person = (id: string) => {
    const u = store.users.get(id)!;
    return { id: u.id, name: u.name };
  };

  app.get('/me/followers', (req, res) => {
    const me = auth(req);
    res.json({ people: store.followersOf(me.id).map(person) });
  });

  app.get('/me/following', (req, res) => {
    const me = auth(req);
    res.json({ people: [...(store.following.get(me.id) ?? [])].map(person) });
  });

  app.delete('/me/followers/:id', (req, res) => {
    const me = auth(req);
    store.unfollow(req.params.id as string, me.id);
    res.status(204).end();
  });

  app.delete('/me/following/:id', (req, res) => {
    const me = auth(req);
    store.unfollow(me.id, req.params.id as string);
    res.status(204).end();
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Malformed JSON' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
