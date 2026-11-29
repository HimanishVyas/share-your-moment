import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AUTO_END_AFTER_MS, CONNECT_WINDOW_MS, createApp, STALE_AFTER_MS } from '../src/app.js';
import { livekit, type Media } from '../src/livekit.js';

// A garden in Ahmedabad, a bench ~60 m away, and a café ~2 km away.
const GARDEN = { lat: 23.0300, lng: 72.5600 };
const BENCH = { lat: 23.0305, lng: 72.5603 };
const CAFE = { lat: 23.0480, lng: 72.5600 };

let clock: number;
let app: ReturnType<typeof createApp>;
let tokens: { room: string; identity: string; name: string; canPublish: boolean }[];
let closed: string[];

const fakeMedia: Media = {
  url: 'ws://livekit.test',
  async token(opts) {
    tokens.push(opts);
    return `token-${tokens.length}`;
  },
  async closeRoom(room) {
    closed.push(room);
  },
};

const as = (id: string) => ({ 'x-user-id': id });
const tick = (ms: number) => {
  clock += ms;
};

async function user(name: string) {
  const res = await request(app).post('/dev/users').send({ name });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

function nearbyMoment(extra: Record<string, unknown> = {}) {
  return { mode: 'nearby', title: 'Evening ragas in the garden', media: 'audio', radiusM: 100, location: GARDEN, ...extra };
}

beforeEach(() => {
  clock = new Date('2026-12-01T18:00:00+05:30').getTime();
  tokens = [];
  closed = [];
  app = createApp({ media: fakeMedia, now: () => new Date(clock), devAuth: true });
});

describe('the example journey', () => {
  it('stranger joins a nearby Moment, connects, and becomes a follower', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const far = await user('Meera');

    // 1. Asha starts an anonymous nearby Moment with a 100 m radius.
    const start = await request(app).post('/moments').set(as(asha)).send(nearbyMoment());
    expect(start.status).toBe(201);
    expect(start.body.moment.anonymous).toBe(true);
    expect(start.body.livekit.token).toBeTruthy();
    expect(tokens[0]).toMatchObject({ canPublish: true, room: start.body.moment.id });
    const id = start.body.moment.id as string;

    // 2. Ravi, on a bench nearby, discovers it. Meera at the café does not.
    const found = await request(app).get('/moments/discover').set(as(ravi)).query(BENCH);
    expect(found.body.nearby).toHaveLength(1);
    const card = found.body.nearby[0];
    expect(card.broadcaster.anonymous).toBe(true);
    expect(card.broadcaster.name).not.toBe('Asha');
    expect(card.broadcaster.id).toBeNull();
    expect(card.distance).toBe('within 100 m');
    expect(JSON.stringify(found.body)).not.toContain(String(GARDEN.lat));
    expect((await request(app).get('/moments/discover').set(as(far)).query(CAFE)).body.nearby).toHaveLength(0);

    // 3. Ravi joins without following. He gets a listen-only token under an alias.
    const join = await request(app).post(`/moments/${id}/join`).set(as(ravi)).send({ location: BENCH });
    expect(join.status).toBe(200);
    expect(join.body.alreadyFollowing).toBe(false);
    expect(tokens[1]).toMatchObject({ canPublish: false, room: id, name: join.body.you.alias });
    expect(tokens[1]!.identity).not.toContain(ravi);

    // Meera can't join by guessing the id from far away.
    expect((await request(app).post(`/moments/${id}/join`).set(as(far)).send({ location: CAFE })).status).toBe(403);

    // 4. Asha switches from music to camera. Same Moment.
    const sw = await request(app).patch(`/moments/${id}`).set(as(asha)).send({ media: 'camera' });
    expect(sw.body.media).toBe('camera');
    expect(sw.body.id).toBe(id);

    // 5. Ravi sends a connection request. He still doesn't learn who Asha is.
    const cr = await request(app).post(`/moments/${id}/connect`).set(as(ravi));
    expect(cr.status).toBe(201);
    expect(cr.body.status).toBe('sent');
    expect(cr.body.to.name).not.toBe('Asha');

    // 6. Asha sees Ravi's request and accepts. Ravi now follows Asha.
    const inbox = await request(app).get('/connections/incoming').set(as(asha));
    expect(inbox.body.requests).toHaveLength(1);
    expect(inbox.body.requests[0].from.name).toBe('Ravi');
    expect((await request(app).post(`/connections/${inbox.body.requests[0].id}/accept`).set(as(asha))).status).toBe(200);

    const out = await request(app).get('/connections/outgoing').set(as(ravi));
    expect(out.body.requests[0]).toMatchObject({ status: 'accepted', to: { name: 'Asha' } });
    expect((await request(app).get('/me/followers').set(as(asha))).body.people).toEqual([{ id: ravi, name: 'Ravi' }]);

    // 7. The Moment ends. The location is wiped and the room is closed.
    const ended = await request(app).post(`/moments/${id}/end`).set(as(asha));
    expect(ended.body.status).toBe('ended');
    expect(closed).toEqual([id]);
    expect((await request(app).get('/moments/discover').set(as(ravi)).query(BENCH)).body.nearby).toHaveLength(0);
    expect((await request(app).post(`/moments/${id}/join`).set(as(ravi)).send({ location: BENCH })).status).toBe(410);
  });
});

describe('followers mode', () => {
  it('lets followers join from anywhere, and nobody else', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const stranger = await user('Kiran');

    // Ravi becomes a follower through a nearby Moment first.
    const first = (await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).body.moment.id;
    await request(app).post(`/moments/${first}/join`).set(as(ravi)).send({ location: BENCH });
    await request(app).post(`/moments/${first}/connect`).set(as(ravi));
    const req = (await request(app).get('/connections/incoming').set(as(asha))).body.requests[0];
    await request(app).post(`/connections/${req.id}/accept`).set(as(asha));
    await request(app).post(`/moments/${first}/end`).set(as(asha));

    // Asha travels to Kerala and opens a Moment for followers.
    const trip = await request(app).post('/moments').set(as(asha)).send({ mode: 'followers', title: 'Backwaters, Alleppey', media: 'camera' });
    expect(trip.status).toBe(201);
    expect(trip.body.moment.anonymous).toBe(false);
    const id = trip.body.moment.id;

    // Ravi in Ahmedabad sees it; Kiran does not.
    const ravis = await request(app).get('/moments/discover').set(as(ravi)).query(CAFE);
    expect(ravis.body.following).toHaveLength(1);
    expect(ravis.body.following[0].broadcaster.name).toBe('Asha');
    expect((await request(app).get('/moments/discover').set(as(stranger)).query(CAFE)).body.following).toHaveLength(0);

    expect((await request(app).post(`/moments/${id}/join`).set(as(ravi)).send({})).status).toBe(200);
    expect((await request(app).post(`/moments/${id}/join`).set(as(stranger)).send({})).status).toBe(403);
  });
});

describe('rules', () => {
  it('one live Moment per broadcaster', async () => {
    const asha = await user('Asha');
    await request(app).post('/moments').set(as(asha)).send(nearbyMoment());
    expect((await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).status).toBe(409);
  });

  it('validates radius', async () => {
    const asha = await user('Asha');
    expect((await request(app).post('/moments').set(as(asha)).send(nearbyMoment({ radiusM: 10 }))).status).toBe(400);
    expect((await request(app).post('/moments').set(as(asha)).send(nearbyMoment({ radiusM: 50_000 }))).status).toBe(400);
  });

  it('only participants can send a connection request, once, within the window', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const lurker = await user('Kiran');
    const id = (await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).body.moment.id;

    expect((await request(app).post(`/moments/${id}/connect`).set(as(lurker))).status).toBe(403);
    await request(app).post(`/moments/${id}/join`).set(as(ravi)).send({ location: BENCH });
    expect((await request(app).post(`/moments/${id}/connect`).set(as(ravi))).status).toBe(201);
    expect((await request(app).post(`/moments/${id}/connect`).set(as(ravi))).status).toBe(409);

    const k = await user('Kiran2');
    await request(app).post(`/moments/${id}/join`).set(as(k)).send({ location: BENCH });
    await request(app).post(`/moments/${id}/end`).set(as(asha));
    tick(CONNECT_WINDOW_MS + 1);
    expect((await request(app).post(`/moments/${id}/connect`).set(as(k))).status).toBe(410);
  });

  it('ignoring is silent: the sender only ever sees "sent"', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const id = (await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).body.moment.id;
    await request(app).post(`/moments/${id}/join`).set(as(ravi)).send({ location: BENCH });
    await request(app).post(`/moments/${id}/connect`).set(as(ravi));
    const req = (await request(app).get('/connections/incoming').set(as(asha))).body.requests[0];
    await request(app).post(`/connections/${req.id}/ignore`).set(as(asha));

    expect((await request(app).get('/connections/outgoing').set(as(ravi))).body.requests[0].status).toBe('sent');
    expect((await request(app).get('/connections/incoming').set(as(asha))).body.requests).toHaveLength(0);
    expect((await request(app).post(`/connections/${req.id}/accept`).set(as(ravi))).status).toBe(403);
  });

  it('hides a Moment whose broadcaster stops checking in, then ends it', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const id = (await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).body.moment.id;

    tick(STALE_AFTER_MS + 1);
    expect((await request(app).get('/moments/discover').set(as(ravi)).query(BENCH)).body.nearby).toHaveLength(0);
    await request(app).post(`/moments/${id}/heartbeat`).set(as(asha)).send({});
    expect((await request(app).get('/moments/discover').set(as(ravi)).query(BENCH)).body.nearby).toHaveLength(1);

    tick(AUTO_END_AFTER_MS + 1);
    await request(app).get('/moments/discover').set(as(ravi)).query(BENCH);
    expect((await request(app).get('/moments/live').set(as(asha))).body.moment).toBeNull();
    expect(closed).toEqual([id]);
  });

  it('a moving broadcaster updates their location with the heartbeat', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const id = (await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).body.moment.id;
    expect((await request(app).get('/moments/discover').set(as(ravi)).query(CAFE)).body.nearby).toHaveLength(0);
    await request(app).post(`/moments/${id}/heartbeat`).set(as(asha)).send({ location: CAFE });
    expect((await request(app).get('/moments/discover').set(as(ravi)).query(CAFE)).body.nearby).toHaveLength(1);
  });

  it('other users cannot control your Moment', async () => {
    const asha = await user('Asha');
    const ravi = await user('Ravi');
    const id = (await request(app).post('/moments').set(as(asha)).send(nearbyMoment())).body.moment.id;
    expect((await request(app).post(`/moments/${id}/end`).set(as(ravi))).status).toBe(403);
    expect((await request(app).patch(`/moments/${id}`).set(as(ravi)).send({ media: 'camera' })).status).toBe(403);
    expect((await request(app).post(`/moments/${id}/host-token`).set(as(ravi))).status).toBe(403);
    expect((await request(app).get('/moments/live')).status).toBe(401);
  });
});

describe('LiveKit tokens', () => {
  it('never grant recording, and listeners cannot publish', async () => {
    const lk = livekit({ url: 'ws://localhost:7880', apiKey: 'devkey', apiSecret: 'secret-secret-secret-secret-secret' });
    const decode = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString());
    const listener = decode(await lk.token({ room: 'r1', identity: 'p-1', name: 'Quiet Koel 12', canPublish: false }));
    expect(listener.video).toMatchObject({ room: 'r1', roomJoin: true, canPublish: false, canSubscribe: true });
    expect(listener.video.roomRecord).toBeFalsy();
    const host = decode(await lk.token({ room: 'r1', identity: 'host-r1', name: 'Asha', canPublish: true }));
    expect(host.video.canPublish).toBe(true);
    expect(host.video.roomRecord).toBeFalsy();
  });
});
