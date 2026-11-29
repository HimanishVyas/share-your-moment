import base64
import json
from datetime import datetime, timedelta, timezone
from unittest import mock

from django.test import TestCase
from rest_framework.test import APIClient

from moments.media import LiveKitMedia
from moments.views import AUTO_END_AFTER, CONNECT_WINDOW, STALE_AFTER

# A garden in Ahmedabad, a bench ~60 m away, and a café ~2 km away.
GARDEN = {"lat": 23.0300, "lng": 72.5600}
BENCH = {"lat": 23.0305, "lng": 72.5603}
CAFE = {"lat": 23.0480, "lng": 72.5600}


class FakeMedia:
    url = "ws://livekit.test"

    def __init__(self):
        self.tokens = []
        self.closed = []

    def token(self, **opts):
        self.tokens.append(opts)
        return f"token-{len(self.tokens)}"

    def close_room(self, room):
        self.closed.append(room)


class Base(TestCase):
    def setUp(self):
        self.clock = datetime(2026, 12, 1, 12, 30, tzinfo=timezone.utc)
        self.media = FakeMedia()
        for p in (
            mock.patch("moments.clock.now", lambda: self.clock),
            mock.patch("moments.views.get_media", lambda: self.media),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.c = APIClient()

    def tick(self, delta: timedelta):
        self.clock += delta

    def user(self, name):
        res = self.c.post("/dev/users", {"name": name}, format="json")
        self.assertEqual(res.status_code, 201)
        return res.json()["id"]

    def call(self, method, path, who=None, body=None, query=None):
        headers = {"x-user-id": who} if who else {}
        fn = getattr(self.c, method)
        if method == "get":
            return fn(path, query or {}, headers=headers)
        return fn(path, body if body is not None else {}, format="json", headers=headers)

    def start(self, who, **extra):
        body = {"mode": "nearby", "title": "Evening ragas in the garden", "media": "audio", "radiusM": 100, "location": GARDEN, **extra}
        return self.call("post", "/moments", who, body)

    def discover(self, who, at):
        return self.call("get", "/moments/discover", who, query=at).json()

    def join(self, who, mid, at=None):
        return self.call("post", f"/moments/{mid}/join", who, {"location": at} if at else {})


class ExampleJourney(Base):
    def test_stranger_joins_connects_and_becomes_follower(self):
        asha, ravi, far = self.user("Asha"), self.user("Ravi"), self.user("Meera")

        # 1. Asha starts an anonymous nearby Moment with a 100 m radius.
        start = self.start(asha)
        self.assertEqual(start.status_code, 201)
        body = start.json()
        self.assertTrue(body["moment"]["anonymous"])
        self.assertTrue(body["livekit"]["token"])
        mid = body["moment"]["id"]
        self.assertEqual(self.media.tokens[0]["can_publish"], True)
        self.assertEqual(self.media.tokens[0]["room"], mid)

        # 2. Ravi, on a bench nearby, discovers it. Meera at the café does not.
        found = self.discover(ravi, BENCH)
        self.assertEqual(len(found["nearby"]), 1)
        card = found["nearby"][0]
        self.assertTrue(card["broadcaster"]["anonymous"])
        self.assertNotEqual(card["broadcaster"]["name"], "Asha")
        self.assertIsNone(card["broadcaster"]["id"])
        self.assertEqual(card["distance"], "within 100 m")
        self.assertNotIn(str(GARDEN["lat"]), json.dumps(found))
        self.assertEqual(self.discover(far, CAFE)["nearby"], [])

        # 3. Ravi joins without following. He gets a listen-only token under an alias.
        j = self.join(ravi, mid, BENCH)
        self.assertEqual(j.status_code, 200)
        self.assertFalse(j.json()["alreadyFollowing"])
        t = self.media.tokens[1]
        self.assertEqual((t["can_publish"], t["room"], t["name"]), (False, mid, j.json()["you"]["alias"]))
        self.assertNotIn(ravi, t["identity"])

        # Meera can't join by guessing the id from far away.
        self.assertEqual(self.join(far, mid, CAFE).status_code, 403)

        # 4. Asha switches from music to camera. Same Moment.
        sw = self.call("patch", f"/moments/{mid}", asha, {"media": "camera"}).json()
        self.assertEqual((sw["media"], sw["id"]), ("camera", mid))

        # 5. Ravi sends a connection request. He still doesn't learn who Asha is.
        cr = self.call("post", f"/moments/{mid}/connect", ravi)
        self.assertEqual(cr.status_code, 201)
        self.assertEqual(cr.json()["status"], "sent")
        self.assertNotEqual(cr.json()["to"]["name"], "Asha")

        # 6. Asha sees Ravi's request and accepts. Ravi now follows Asha.
        inbox = self.call("get", "/connections/incoming", asha).json()["requests"]
        self.assertEqual(len(inbox), 1)
        self.assertEqual(inbox[0]["from"]["name"], "Ravi")
        self.assertEqual(self.call("post", f"/connections/{inbox[0]['id']}/accept", asha).status_code, 200)

        out = self.call("get", "/connections/outgoing", ravi).json()["requests"][0]
        self.assertEqual((out["status"], out["to"]["name"]), ("accepted", "Asha"))
        self.assertEqual(self.call("get", "/me/followers", asha).json()["people"], [{"id": ravi, "name": "Ravi"}])

        # 7. The Moment ends. The location is wiped and the room is closed.
        ended = self.call("post", f"/moments/{mid}/end", asha).json()
        self.assertEqual(ended["status"], "ended")
        self.assertEqual(self.media.closed, [mid])
        self.assertEqual(self.discover(ravi, BENCH)["nearby"], [])
        self.assertEqual(self.join(ravi, mid, BENCH).status_code, 410)


class FollowersMode(Base):
    def test_followers_join_from_anywhere_and_nobody_else(self):
        asha, ravi, stranger = self.user("Asha"), self.user("Ravi"), self.user("Kiran")

        # Ravi becomes a follower through a nearby Moment first.
        first = self.start(asha).json()["moment"]["id"]
        self.join(ravi, first, BENCH)
        self.call("post", f"/moments/{first}/connect", ravi)
        req = self.call("get", "/connections/incoming", asha).json()["requests"][0]
        self.call("post", f"/connections/{req['id']}/accept", asha)
        self.call("post", f"/moments/{first}/end", asha)

        # Asha travels to Kerala and opens a Moment for followers.
        trip = self.call("post", "/moments", asha, {"mode": "followers", "title": "Backwaters, Alleppey", "media": "camera"})
        self.assertEqual(trip.status_code, 201)
        self.assertFalse(trip.json()["moment"]["anonymous"])
        mid = trip.json()["moment"]["id"]

        # Ravi in Ahmedabad sees it; Kiran does not.
        ravis = self.discover(ravi, CAFE)["following"]
        self.assertEqual(len(ravis), 1)
        self.assertEqual(ravis[0]["broadcaster"]["name"], "Asha")
        self.assertEqual(self.discover(stranger, CAFE)["following"], [])

        self.assertEqual(self.join(ravi, mid).status_code, 200)
        self.assertEqual(self.join(stranger, mid).status_code, 403)


class Rules(Base):
    def test_one_live_moment_per_broadcaster(self):
        asha = self.user("Asha")
        self.start(asha)
        self.assertEqual(self.start(asha).status_code, 409)

    def test_validates_radius_and_location(self):
        asha = self.user("Asha")
        self.assertEqual(self.start(asha, radiusM=10).status_code, 400)
        self.assertEqual(self.start(asha, radiusM=50_000).status_code, 400)
        res = self.call("post", "/moments", asha, {"mode": "nearby", "title": "x", "radiusM": 100})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()["issues"][0]["path"], "location")

    def test_only_participants_connect_once_within_window(self):
        asha, ravi, lurker = self.user("Asha"), self.user("Ravi"), self.user("Kiran")
        mid = self.start(asha).json()["moment"]["id"]

        self.assertEqual(self.call("post", f"/moments/{mid}/connect", lurker).status_code, 403)
        self.join(ravi, mid, BENCH)
        self.assertEqual(self.call("post", f"/moments/{mid}/connect", ravi).status_code, 201)
        self.assertEqual(self.call("post", f"/moments/{mid}/connect", ravi).status_code, 409)

        late = self.user("Kiran2")
        self.join(late, mid, BENCH)
        self.call("post", f"/moments/{mid}/end", asha)
        self.tick(CONNECT_WINDOW + timedelta(seconds=1))
        self.assertEqual(self.call("post", f"/moments/{mid}/connect", late).status_code, 410)

    def test_ignoring_is_silent(self):
        asha, ravi = self.user("Asha"), self.user("Ravi")
        mid = self.start(asha).json()["moment"]["id"]
        self.join(ravi, mid, BENCH)
        self.call("post", f"/moments/{mid}/connect", ravi)
        req = self.call("get", "/connections/incoming", asha).json()["requests"][0]
        self.call("post", f"/connections/{req['id']}/ignore", asha)

        self.assertEqual(self.call("get", "/connections/outgoing", ravi).json()["requests"][0]["status"], "sent")
        self.assertEqual(self.call("get", "/connections/incoming", asha).json()["requests"], [])
        self.assertEqual(self.call("post", f"/connections/{req['id']}/accept", ravi).status_code, 403)

    def test_hides_then_ends_a_silent_moment(self):
        asha, ravi = self.user("Asha"), self.user("Ravi")
        mid = self.start(asha).json()["moment"]["id"]

        self.tick(STALE_AFTER + timedelta(seconds=1))
        self.assertEqual(self.discover(ravi, BENCH)["nearby"], [])
        self.call("post", f"/moments/{mid}/heartbeat", asha)
        self.assertEqual(len(self.discover(ravi, BENCH)["nearby"]), 1)

        self.tick(AUTO_END_AFTER + timedelta(seconds=1))
        self.discover(ravi, BENCH)
        self.assertIsNone(self.call("get", "/moments/live", asha).json()["moment"])
        self.assertEqual(self.media.closed, [mid])

    def test_moving_broadcaster_updates_location(self):
        asha, ravi = self.user("Asha"), self.user("Ravi")
        mid = self.start(asha).json()["moment"]["id"]
        self.assertEqual(self.discover(ravi, CAFE)["nearby"], [])
        self.call("post", f"/moments/{mid}/heartbeat", asha, {"location": CAFE})
        self.assertEqual(len(self.discover(ravi, CAFE)["nearby"]), 1)

    def test_others_cannot_control_your_moment(self):
        asha, ravi = self.user("Asha"), self.user("Ravi")
        mid = self.start(asha).json()["moment"]["id"]
        self.assertEqual(self.call("post", f"/moments/{mid}/end", ravi).status_code, 403)
        self.assertEqual(self.call("patch", f"/moments/{mid}", ravi, {"media": "camera"}).status_code, 403)
        self.assertEqual(self.call("post", f"/moments/{mid}/host-token", ravi).status_code, 403)
        res = self.call("get", "/moments/live")
        self.assertEqual(res.status_code, 401)
        self.assertEqual(res.json(), {"error": "Unknown user. Send x-user-id."})


class LiveKitTokens(TestCase):
    def test_never_grant_recording_and_listeners_cannot_publish(self):
        lk = LiveKitMedia("ws://localhost:7880", "devkey", "secret-secret-secret-secret-secret")

        def decode(jwt):
            part = jwt.split(".")[1]
            return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))

        listener = decode(lk.token(room="r1", identity="p-1", name="Quiet Koel 12", can_publish=False))["video"]
        self.assertEqual(listener["room"], "r1")
        self.assertTrue(listener["roomJoin"])
        self.assertTrue(listener["canSubscribe"])
        self.assertFalse(listener.get("canPublish", True))
        self.assertFalse(listener.get("roomRecord", False))

        host = decode(lk.token(room="r1", identity="host-r1", name="Asha", can_publish=True))["video"]
        self.assertTrue(host.get("canPublish", True))
        self.assertFalse(host.get("roomRecord", False))
