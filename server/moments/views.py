"""
The whole API. Paths and JSON shapes match what the Expo app expects (camelCase).

Privacy rules live here:
- the exact location never appears in a response,
- an anonymous broadcaster is only ever shown by alias,
- joining re-checks the radius on the server,
- "ignored" is never shown to the sender.
"""

import re
import secrets
from datetime import timedelta
from io import BytesIO
from pathlib import Path

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import FileResponse
from rest_framework.decorators import api_view, parser_classes
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from . import clock
from .auth import current_member
from .errors import HttpError
from .geo import distance_bucket, haversine
from .media import get_media
from . import radio
from .models import ArchiveItem, ConnectionRequest, Follow, Member, Moment, MomentPhoto, MomentTrack, Participant
from .serializers import DevUser, EndMoment, Heartbeat, LatLng as LatLngQuery, NewMoment, NowPlaying, OptionalLocation, UpdateMoment, UpdateProfile

# A Moment drops out of discovery if the broadcaster's app stops checking in for this long...
STALE_AFTER = timedelta(minutes=2)
# ...and is ended for good after this long.
AUTO_END_AFTER = timedelta(minutes=10)
# Participants may still send a connection request this long after a Moment ends.
CONNECT_WINDOW = timedelta(minutes=30)
# Things a broadcaster keeps stay in their private archive this long, then are deleted.
ARCHIVE_RETENTION = timedelta(days=7)
MAX_PHOTO_BYTES = 8 * 1024 * 1024
MAX_PHOTOS_PER_MOMENT = 30
MAX_TRACK_BYTES = 25 * 1024 * 1024
MAX_TRACKS_PER_MOMENT = 20

ADJECTIVES = ["Quiet", "Golden", "Wandering", "Misty", "Sunny", "Gentle", "Starry", "Breezy", "Velvet", "Amber"]
NOUNS = ["Sparrow", "Lotus", "River", "Monsoon", "Peacock", "Banyan", "Firefly", "Comet", "Tide", "Koel"]


def random_alias() -> str:
    return f"{secrets.choice(ADJECTIVES)} {secrets.choice(NOUNS)} {secrets.randbelow(90) + 10}"


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z") if dt else None


# ---- helpers ----------------------------------------------------------------


def follows(follower: Member, target_id) -> bool:
    return Follow.objects.filter(follower=follower, target_id=target_id).exists()


def end_moment(m: Moment) -> None:
    if m.status == Moment.Status.ENDED:
        return
    m.status = Moment.Status.ENDED
    m.ended_at = clock.now()
    # Keep only minimal technical/safety metadata. The location is gone for good.
    m.lat = m.lng = None
    m.save()
    # Photos shared in the room disappear with it, unless the broadcaster kept them.
    for p in m.photos.all():
        if not ArchiveItem.objects.filter(photo=p).exists():
            delete_file(p.file)
        p.delete()
    # Music files never outlive the Moment, and are never archived.
    for t in m.tracks.all():
        delete_file(t.file)
        t.delete()
    m.now_playing = None
    m.save(update_fields=["now_playing"])
    get_media().close_room(str(m.id))


def delete_file(rel: str) -> None:
    if rel:
        (Path(settings.MEDIA_ROOT) / rel).unlink(missing_ok=True)


def sweep_archive() -> None:
    """Delete archive items past their retention period, files included."""
    for item in ArchiveItem.objects.filter(expires_at__lte=clock.now()):
        delete_file(item.file)
        item.delete()


def sweep() -> None:
    """End Moments whose broadcaster vanished (app killed, phone died), and expire old archive items."""
    sweep_archive()
    for m in Moment.objects.filter(status=Moment.Status.LIVE, last_seen_at__lt=clock.now() - AUTO_END_AFTER):
        end_moment(m)


def is_fresh(m: Moment) -> bool:
    return m.status == Moment.Status.LIVE and clock.now() - m.last_seen_at <= STALE_AFTER


def get_moment(moment_id) -> Moment:
    m = Moment.objects.select_related("broadcaster").filter(id=moment_id).first()
    if m is None:
        raise HttpError(404, "Moment not found")
    return m


def own_moment(request, moment_id) -> tuple[Member, Moment]:
    me = current_member(request)
    m = get_moment(moment_id)
    if m.broadcaster_id != me.id:
        raise HttpError(403, "Not your Moment")
    return me, m


def location_of(m: Moment):
    return (m.lat, m.lng) if m.lat is not None and m.lng is not None else None


def public_view(m: Moment, at: dict | None = None) -> dict:
    """What anyone else may see about a Moment. Never the exact location, never the real name when anonymous."""
    host = m.broadcaster
    loc = location_of(m)
    return {
        "id": str(m.id),
        "title": m.title,
        "mode": m.mode,
        "media": m.media,
        "status": m.status,
        "broadcaster": {"id": None, "name": m.alias, "anonymous": True}
        if m.anonymous
        else {"id": str(host.id), "name": host.name, "anonymous": False},
        "distance": distance_bucket(haversine((at["lat"], at["lng"]), loc)) if at and loc else None,
        "participantCount": m.participants.count(),
        "startedAt": iso(m.started_at),
        "nowPlaying": now_playing_view(m),
    }


def now_playing_view(m: Moment) -> dict | None:
    """What the radio is playing, with the position moved on to right now so a late joiner lands in sync."""
    np = m.now_playing
    if not np or m.status != Moment.Status.LIVE:
        return None
    position = np["positionMs"]
    if np["playing"]:
        from datetime import datetime

        elapsed = clock.now() - datetime.fromisoformat(np["updatedAt"].replace("Z", "+00:00"))
        position += max(0, int(elapsed.total_seconds() * 1000))
    view = {k: np.get(k) for k in ("provider", "ref", "title", "author", "thumb", "playing", "link", "url")}
    view["positionMs"] = position
    return view


def host_view(m: Moment) -> dict:
    return {
        **public_view(m),
        "radiusM": m.radius_m,
        "anonymous": m.anonymous,
        "lastSeenAt": iso(m.last_seen_at),
        "endedAt": iso(m.ended_at),
    }


def join_blocker(member: Member, m: Moment, at: dict | None) -> str | None:
    """Why `member` may not join `m`, or None if they may."""
    if not is_fresh(m):
        return "This Moment has ended"
    if m.broadcaster_id == member.id:
        return "You are the broadcaster"
    if m.mode == Moment.Mode.FOLLOWERS:
        return None if follows(member, m.broadcaster_id) else "This Moment is open to followers only"
    loc = location_of(m)
    if not at or not loc:
        return "Share your location to join a nearby Moment"
    return None if haversine((at["lat"], at["lng"]), loc) <= m.radius_m else "You are outside this Moment’s radius"


def livekit_access(token: str) -> dict:
    return {"url": get_media().url, "token": token}


def host_token(me: Member, m: Moment) -> str:
    return get_media().token(room=str(m.id), identity=f"host-{m.id}", name=m.alias if m.anonymous else me.name, can_publish=True)


def person(u: Member) -> dict:
    return {"id": str(u.id), "name": u.name, "handle": u.handle, "avatarHue": u.avatar_hue}


def make_handle(name: str) -> str:
    base = re.sub(r"[^a-z0-9_]", "", name.lower().replace(" ", "_"))[:20] or "moment"
    for _ in range(20):
        h = f"{base}_{secrets.randbelow(900) + 100}"
        if not Member.objects.filter(handle=h).exists():
            return h
    return f"{base}_{secrets.token_hex(4)}"


def valid(serializer_cls, data):
    s = serializer_cls(data=data if data is not None else {})
    s.is_valid(raise_exception=True)
    return s.validated_data


# ---- basics -----------------------------------------------------------------


@api_view(["GET"])
def health(request):
    return Response({"ok": True})


@api_view(["GET", "POST"])
def dev_users(request):
    if not settings.DEV_AUTH:
        raise HttpError(404, "Not found")
    if request.method == "GET":
        # Dev-only account switcher.
        return Response({"people": [person(u) for u in Member.objects.order_by("-created_at")[:30]]})
    body = valid(DevUser, request.data)
    u = Member.objects.create(name=body["name"], handle=make_handle(body["name"]), avatar_hue=secrets.randbelow(12))
    return Response(person(u), status=201)


def profile_view(u: Member, *, viewer: Member | None) -> dict:
    """
    A profile. Anonymous Moments are never counted or linked here, so a profile
    can't be used to unmask who was broadcasting anonymously.
    """
    own = viewer is not None and viewer.id == u.id
    moments = Moment.objects.filter(broadcaster=u)
    data = {
        **person(u),
        "bio": u.bio,
        "followers": Follow.objects.filter(target=u).count(),
        "following": Follow.objects.filter(follower=u).count(),
        "moments": moments.count() if own else moments.filter(anonymous=False).count(),
    }
    if own:
        data["archive"] = ArchiveItem.objects.filter(owner=u, expires_at__gt=clock.now()).count()
        return data
    you_follow = viewer is not None and follows(viewer, u.id)
    live = None
    if you_follow:
        lm = moments.filter(status=Moment.Status.LIVE, mode=Moment.Mode.FOLLOWERS, last_seen_at__gte=clock.now() - STALE_AFTER).first()
        live = public_view(lm) if lm else None
    return {
        **data,
        "youFollow": you_follow,
        "followsYou": viewer is not None and follows(u, viewer.id),
        "live": live,
    }


@api_view(["GET", "PATCH"])
def me(request):
    me = current_member(request)
    if request.method == "PATCH":
        body = valid(UpdateProfile, request.data)
        for field, attr in (("name", "name"), ("bio", "bio"), ("handle", "handle"), ("avatarHue", "avatar_hue")):
            if field in body:
                setattr(me, attr, body[field])
        try:
            with transaction.atomic():
                me.save()
        except IntegrityError:
            raise HttpError(409, "That username is taken") from None
    sweep_archive()
    return Response(profile_view(me, viewer=me))


@api_view(["GET"])
def member_profile(request, member_id):
    viewer = current_member(request)
    u = Member.objects.filter(id=member_id).first()
    if u is None:
        raise HttpError(404, "Not found")
    return Response(profile_view(u, viewer=viewer))


# ---- Start a Moment ---------------------------------------------------------


@api_view(["POST"])
def start_moment(request):
    me = current_member(request)
    body = valid(NewMoment, request.data)
    sweep()
    with transaction.atomic():
        if Moment.objects.filter(broadcaster=me, status=Moment.Status.LIVE).exists():
            raise HttpError(409, "You already have a live Moment. End it first.")
        nearby = body["mode"] == Moment.Mode.NEARBY
        stamp = clock.now()
        m = Moment.objects.create(
            broadcaster=me,
            title=body["title"],
            mode=body["mode"],
            media=body["media"],
            radius_m=body["radiusM"] if nearby else None,
            # Followers already know who you are, so a followers Moment is never anonymous.
            anonymous=body["anonymous"] if nearby else False,
            alias=random_alias(),
            lat=body["location"]["lat"] if nearby else None,
            lng=body["location"]["lng"] if nearby else None,
            started_at=stamp,
            last_seen_at=stamp,
        )
    return Response({"moment": host_view(m), "livekit": livekit_access(host_token(me, m))}, status=201)


@api_view(["GET"])
def my_live_moment(request):
    me = current_member(request)
    sweep()
    m = Moment.objects.select_related("broadcaster").filter(broadcaster=me, status=Moment.Status.LIVE).first()
    return Response({"moment": host_view(m) if m else None})


@api_view(["POST"])
def moment_host_token(request, moment_id):
    me, m = own_moment(request, moment_id)
    if m.status != Moment.Status.LIVE:
        raise HttpError(409, "Moment has ended")
    return Response({"livekit": livekit_access(host_token(me, m))})


@api_view(["POST"])
def heartbeat(request, moment_id):
    """Broadcaster's app calls this every ~30 s. Location may change (e.g. on a train)."""
    _, m = own_moment(request, moment_id)
    body = valid(Heartbeat, request.data)
    if m.status != Moment.Status.LIVE:
        raise HttpError(409, "Moment has ended")
    record_stats(m, body)
    m.last_seen_at = clock.now()
    if body.get("location") and m.mode == Moment.Mode.NEARBY:
        m.lat, m.lng = body["location"]["lat"], body["location"]["lng"]
    m.save()
    return Response(host_view(m))


@api_view(["PATCH"])
def update_moment(request, moment_id):
    """Switch what is being shared without ending the Moment."""
    _, m = own_moment(request, moment_id)
    body = valid(UpdateMoment, request.data)
    if m.status != Moment.Status.LIVE:
        raise HttpError(409, "Moment has ended")
    if body.get("media"):
        m.media = body["media"]
    if body.get("title"):
        m.title = body["title"]
    m.last_seen_at = clock.now()
    m.save()
    return Response(host_view(m))


def record_stats(m: Moment, body: dict) -> None:
    m.peak_listeners = max(m.peak_listeners, body.get("peakListeners", 0))
    m.reaction_count = max(m.reaction_count, body.get("reactions", 0))


@api_view(["POST"])
def end(request, moment_id):
    me, m = own_moment(request, moment_id)
    body = valid(EndMoment, request.data)
    was_live = m.status == Moment.Status.LIVE
    if was_live:
        record_stats(m, body)
    end_moment(m)
    if was_live and body["keepSummary"]:
        ArchiveItem.objects.create(owner=me, kind=ArchiveItem.Kind.SUMMARY, **archive_fields(m))
    return Response(host_view(m))


# ---- Radio: listen-along and the host's own music files ---------------------


@api_view(["PUT", "DELETE"])
def now_playing(request, moment_id):
    """
    The host sets what the radio is playing (or stops it). For YouTube and Spotify
    only the track and position are stored; listeners play it from the service.
    """
    _, m = own_moment(request, moment_id)
    if m.status != Moment.Status.LIVE:
        raise HttpError(409, "Moment has ended")
    if request.method == "DELETE":
        m.now_playing = None
    else:
        body = valid(NowPlaying, request.data)
        provider = body["provider"]
        np = {"provider": provider, "positionMs": body["positionMs"], "playing": body["playing"], "updatedAt": iso(clock.now())}
        if provider == "file":
            t = m.tracks.filter(id=body.get("trackId")).first() if body.get("trackId") else None
            if t is None:
                raise HttpError(400, "Upload the music file first")
            np.update(ref=str(t.id), title=t.title, author="", thumb="", url=photo_url("t", t.id, t.key))
        else:
            ref = radio.parse_link(provider, body.get("link", ""))
            if ref is None:
                raise HttpError(400, f"That doesn't look like a {'YouTube' if provider == 'youtube' else 'Spotify track'} link")
            same = m.now_playing and m.now_playing.get("ref") == ref
            meta = {k: m.now_playing.get(k, "") for k in ("title", "author", "thumb")} if same else radio.oembed(provider, ref)
            np.update(ref=ref, link=radio.canonical_url(provider, ref), title=meta.get("title") or ("YouTube video" if provider == "youtube" else "Spotify track"), author=meta.get("author", ""), thumb=meta.get("thumb", ""))
        m.now_playing = np
        if m.media != Moment.Media.RADIO:
            m.media = Moment.Media.RADIO
    m.last_seen_at = clock.now()
    m.save()
    return Response({"nowPlaying": now_playing_view(m)})


@api_view(["POST"])
@parser_classes([MultiPartParser])
def moment_tracks(request, moment_id):
    """The host uploads a music file they have the rights to. Deleted when the Moment ends."""
    _, m = own_moment(request, moment_id)
    if m.status != Moment.Status.LIVE:
        raise HttpError(409, "Moment has ended")
    if str(request.data.get("ownRights", "")).lower() != "true":
        raise HttpError(400, "Confirm you have the right to share this music")
    f = request.FILES.get("audio")
    if f is None:
        raise HttpError(400, "Attach a music file")
    if f.size > MAX_TRACK_BYTES:
        raise HttpError(413, "Music file is too large (25 MB max)")
    if m.tracks.count() >= MAX_TRACKS_PER_MOMENT:
        raise HttpError(409, "That's the most music files for one Moment")
    ext = Path(f.name or "").suffix.lower()
    ctype = (f.content_type or "").split(";")[0].lower()
    if ctype not in radio.AUDIO_TYPES and ext not in radio.EXT_TYPES:
        raise HttpError(400, "Use an MP3, M4A, AAC, OGG, WAV or FLAC file")
    if ctype not in radio.AUDIO_TYPES:
        ctype = radio.EXT_TYPES[ext]
    t = MomentTrack(moment=m, key=secrets.token_urlsafe(24), title=(Path(f.name or "Music").stem or "Music")[:120], content_type=ctype, created_at=clock.now())
    t.file = f"tracks/{m.id}/{t.id}{radio.AUDIO_TYPES[ctype]}"
    path = Path(settings.MEDIA_ROOT) / t.file
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as out:
        for chunk in f.chunks():
            out.write(chunk)
    t.save()
    return Response({"id": str(t.id), "title": t.title, "url": photo_url("t", t.id, t.key)}, status=201)


# ---- Photos and the private archive ----------------------------------------


def archive_fields(m: Moment) -> dict:
    stamp = clock.now()
    return {
        "moment_title": m.title,
        "moment_mode": m.mode,
        "moment_started_at": m.started_at,
        "duration_s": int(((m.ended_at or stamp) - m.started_at).total_seconds()),
        "peak_listeners": m.peak_listeners,
        "reaction_count": m.reaction_count,
        "created_at": stamp,
        "expires_at": stamp + ARCHIVE_RETENTION,
    }


def photo_url(kind: str, obj_id, key: str) -> str:
    return f"/files/{kind}/{obj_id}/{key}"


def photo_view(p: MomentPhoto) -> dict:
    return {"id": str(p.id), "url": photo_url("p", p.id, p.key), "createdAt": iso(p.created_at)}


def host_photo_view(p: MomentPhoto) -> dict:
    return {**photo_view(p), "kept": ArchiveItem.objects.filter(photo=p).exists()}


def archive_view(a: ArchiveItem) -> dict:
    left = a.expires_at - clock.now()
    return {
        "id": str(a.id),
        "kind": a.kind,
        "url": photo_url("a", a.id, a.key) if a.file else None,
        "moment": {"title": a.moment_title, "mode": a.moment_mode, "startedAt": iso(a.moment_started_at)},
        "durationS": a.duration_s,
        "peakListeners": a.peak_listeners,
        "reactions": a.reaction_count,
        "createdAt": iso(a.created_at),
        "expiresAt": iso(a.expires_at),
        "daysLeft": max(0, left.days + (1 if left.seconds else 0)),
    }


def clean_image(upload) -> tuple[bytes, str]:
    """Accept only real JPEG/PNG/WebP images, and re-encode them so no EXIF (GPS!) survives."""
    from PIL import Image, ImageOps

    if upload is None:
        raise HttpError(400, "Attach a photo")
    if upload.size > MAX_PHOTO_BYTES:
        raise HttpError(413, "Photo is too large (8 MB max)")
    try:
        img = Image.open(upload)
        img.load()
    except Exception:  # noqa: BLE001
        raise HttpError(400, "That file is not a photo") from None
    if img.format not in ("JPEG", "PNG", "WEBP", "MPO"):
        raise HttpError(400, "Use a JPEG, PNG or WebP photo")
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((1600, 1600))
    out = BytesIO()
    img.save(out, "JPEG", quality=85)
    return out.getvalue(), ".jpg"


@api_view(["GET", "POST"])
@parser_classes([MultiPartParser])
def moment_photos(request, moment_id):
    """POST: the broadcaster shares a photo into the room. GET: the photos shared so far (host or participants)."""
    me = current_member(request)
    m = get_moment(moment_id)
    is_host = m.broadcaster_id == me.id
    if request.method == "GET":
        if not is_host and not Participant.objects.filter(moment=m, member=me).exists():
            raise HttpError(403, "Join the Moment first")
        photos = m.photos.order_by("created_at")
        return Response({"photos": [host_photo_view(p) if is_host else photo_view(p) for p in photos]})

    if not is_host:
        raise HttpError(403, "Not your Moment")
    if m.status != Moment.Status.LIVE:
        raise HttpError(409, "Moment has ended")
    if m.photos.count() >= MAX_PHOTOS_PER_MOMENT:
        raise HttpError(409, "That's the most photos for one Moment")
    data, ext = clean_image(request.FILES.get("photo"))
    p = MomentPhoto(moment=m, key=secrets.token_urlsafe(24), created_at=clock.now())
    p.file = f"moments/{m.id}/{p.id}{ext}"
    path = Path(settings.MEDIA_ROOT) / p.file
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    p.save()
    m.last_seen_at = clock.now()
    m.save(update_fields=["last_seen_at"])
    return Response(host_photo_view(p), status=201)


@api_view(["POST", "DELETE"])
def keep_photo(request, moment_id, photo_id):
    """The broadcaster taps Keep (POST) or un-Keep (DELETE) on a photo they shared."""
    me, m = own_moment(request, moment_id)
    p = m.photos.filter(id=photo_id).first()
    if p is None:
        raise HttpError(404, "Photo not found")
    existing = ArchiveItem.objects.filter(photo=p).first()
    if request.method == "DELETE":
        if existing:
            existing.delete()
        return Response(host_photo_view(p))
    if existing is None:
        ArchiveItem.objects.create(owner=me, kind=ArchiveItem.Kind.PHOTO, photo=p, file=p.file, key=secrets.token_urlsafe(24), **archive_fields(m))
    return Response(host_photo_view(p))


@api_view(["GET"])
def archive(request):
    me = current_member(request)
    sweep_archive()
    items = ArchiveItem.objects.filter(owner=me).order_by("-created_at")
    return Response({"items": [archive_view(a) for a in items], "retentionDays": ARCHIVE_RETENTION.days})


@api_view(["DELETE"])
def archive_item(request, item_id):
    me = current_member(request)
    a = ArchiveItem.objects.filter(id=item_id, owner=me).first()
    if a:
        if a.photo_id is None or a.photo is None:
            delete_file(a.file)
        a.delete()
    return Response(status=204)


def serve_file(request, kind, obj_id, key):
    """
    Photos are reached only by an unguessable key. A Moment's photos stop being
    served the moment it ends; archive photos are deleted when they expire.
    """
    from django.http import Http404

    if kind not in ("p", "a", "t"):
        raise Http404()
    content_type = "image/jpeg"
    if kind == "t":
        obj = MomentTrack.objects.select_related("moment").filter(id=obj_id, key=key).first()
        if obj is None or obj.moment.status != Moment.Status.LIVE:
            raise Http404()
        content_type = obj.content_type
    elif kind == "p":
        obj = MomentPhoto.objects.select_related("moment").filter(id=obj_id, key=key).first()
        if obj is None or obj.moment.status != Moment.Status.LIVE:
            raise Http404()
    else:
        obj = ArchiveItem.objects.filter(id=obj_id, key=key, expires_at__gt=clock.now()).first()
        if obj is None or not obj.file:
            raise Http404()
    path = Path(settings.MEDIA_ROOT) / obj.file
    if not path.exists():
        raise Http404()
    res = ranged(request, path, content_type) if kind == "t" else FileResponse(path.open("rb"), content_type=content_type)
    res["Cache-Control"] = "private, no-store"
    res["Access-Control-Allow-Origin"] = "*"
    return res


# ---- Discover and join ------------------------------------------------------


@api_view(["GET"])
def discover(request):
    me = current_member(request)
    at = valid(LatLngQuery, request.query_params)
    sweep()
    fresh = [
        m
        for m in Moment.objects.select_related("broadcaster").filter(status=Moment.Status.LIVE, last_seen_at__gte=clock.now() - STALE_AFTER)
        if m.broadcaster_id != me.id
    ]
    followed = set(Follow.objects.filter(follower=me).values_list("target_id", flat=True))
    nearby = [m for m in fresh if m.mode == Moment.Mode.NEARBY and join_blocker(me, m, at) is None]
    following = [m for m in fresh if m.mode == Moment.Mode.FOLLOWERS and m.broadcaster_id in followed]
    return Response({"nearby": [public_view(m, at) for m in nearby], "following": [public_view(m) for m in following]})


@api_view(["POST"])
def join(request, moment_id):
    """Join without following. Location is re-checked here, not trusted from discovery."""
    me = current_member(request)
    m = get_moment(moment_id)
    at = valid(OptionalLocation, request.data).get("location")
    blocker = join_blocker(me, m, at)
    if blocker:
        raise HttpError(403 if m.status == Moment.Status.LIVE else 410, blocker)

    p, _ = Participant.objects.get_or_create(moment=m, member=me, defaults={"alias": random_alias(), "joined_at": clock.now()})
    token = get_media().token(room=str(m.id), identity=f"p-{secrets.token_hex(6)}", name=p.alias, can_publish=False)
    return Response(
        {
            "moment": public_view(m, at),
            "you": {"alias": p.alias},
            "livekit": livekit_access(token),
            "alreadyFollowing": follows(me, m.broadcaster_id),
            "photos": [photo_view(p) for p in m.photos.order_by("created_at")],
        }
    )


# ---- Connection requests ----------------------------------------------------


def outgoing_view(r: ConnectionRequest) -> dict:
    """
    "Ignored" is never shown to the sender: it just stays "sent". No rejection notices.
    """
    m = r.moment
    accepted = r.status == ConnectionRequest.Status.ACCEPTED
    return {
        "id": str(r.id),
        "status": "accepted" if accepted else "sent",
        "moment": {"id": str(m.id), "title": m.title},
        "to": person(r.recipient) if accepted or not m.anonymous else {"id": None, "name": m.alias},
        "createdAt": iso(r.created_at),
    }


def incoming_view(r: ConnectionRequest) -> dict:
    return {
        "id": str(r.id),
        "status": r.status,
        "moment": {"id": str(r.moment.id), "title": r.moment.title},
        "from": person(r.sender),
        "createdAt": iso(r.created_at),
    }


@api_view(["POST"])
def connect(request, moment_id):
    """
    A participant asks to connect with the broadcaster. The broadcaster sees the
    requester's real name (they chose to reveal it). The requester still does not
    learn an anonymous broadcaster's identity unless the request is accepted.
    """
    me = current_member(request)
    m = get_moment(moment_id)
    if not Participant.objects.filter(moment=m, member=me).exists():
        raise HttpError(403, "Join the Moment first")
    if m.status == Moment.Status.ENDED and clock.now() - m.ended_at > CONNECT_WINDOW:
        raise HttpError(410, "Too late to connect from this Moment")
    if follows(me, m.broadcaster_id):
        raise HttpError(409, "You already follow them")
    if ConnectionRequest.objects.filter(sender=me, recipient_id=m.broadcaster_id).exclude(status=ConnectionRequest.Status.ACCEPTED).exists():
        raise HttpError(409, "Request already sent")
    r = ConnectionRequest.objects.create(moment=m, sender=me, recipient_id=m.broadcaster_id, created_at=clock.now())
    return Response(outgoing_view(r), status=201)


_REQ = ConnectionRequest.objects.select_related("moment", "sender", "recipient").order_by("created_at")


@api_view(["GET"])
def incoming(request):
    me = current_member(request)
    return Response({"requests": [incoming_view(r) for r in _REQ.filter(recipient=me, status=ConnectionRequest.Status.PENDING)]})


@api_view(["GET"])
def outgoing(request):
    me = current_member(request)
    return Response({"requests": [outgoing_view(r) for r in _REQ.filter(sender=me)]})


def decide(request, request_id) -> ConnectionRequest:
    me = current_member(request)
    r = _REQ.filter(id=request_id).first()
    if r is None:
        raise HttpError(404, "Request not found")
    if r.recipient_id != me.id:
        raise HttpError(403, "Not your request")
    if r.status != ConnectionRequest.Status.PENDING:
        raise HttpError(409, f"Request is {r.status}")
    r.decided_at = clock.now()
    return r


@api_view(["POST"])
def accept(request, request_id):
    r = decide(request, request_id)
    with transaction.atomic():
        r.status = ConnectionRequest.Status.ACCEPTED
        r.save()
        Follow.objects.get_or_create(follower_id=r.sender_id, target_id=r.recipient_id)
    return Response(incoming_view(r))


@api_view(["POST"])
def ignore(request, request_id):
    r = decide(request, request_id)
    r.status = ConnectionRequest.Status.IGNORED
    r.save()
    return Response(incoming_view(r))


# ---- Followers --------------------------------------------------------------


@api_view(["GET"])
def followers(request):
    me = current_member(request)
    return Response({"people": [person(f.follower) for f in Follow.objects.filter(target=me).select_related("follower").order_by("created_at")]})


@api_view(["GET"])
def following(request):
    me = current_member(request)
    return Response({"people": [person(f.target) for f in Follow.objects.filter(follower=me).select_related("target").order_by("created_at")]})


@api_view(["DELETE"])
def remove_follower(request, member_id):
    me = current_member(request)
    Follow.objects.filter(follower_id=member_id, target=me).delete()
    return Response(status=204)


@api_view(["DELETE"])
def unfollow(request, member_id):
    me = current_member(request)
    Follow.objects.filter(follower=me, target_id=member_id).delete()
    return Response(status=204)


def ranged(request, path: Path, content_type: str):
    """Serve a music file with HTTP Range support, so players can seek (needed to stay in sync)."""
    from django.http import HttpResponse

    size = path.stat().st_size
    m = re.match(r"bytes=(\d*)-(\d*)", request.headers.get("Range", ""))
    if not m or (not m.group(1) and not m.group(2)):
        res = FileResponse(path.open("rb"), content_type=content_type)
        res["Accept-Ranges"] = "bytes"
        return res
    if m.group(1):
        start = int(m.group(1))
        end = min(int(m.group(2)) if m.group(2) else size - 1, size - 1)
    else:
        start, end = max(0, size - int(m.group(2))), size - 1
    if start >= size or start > end:
        res = HttpResponse(status=416)
        res["Content-Range"] = f"bytes */{size}"
        return res
    with path.open("rb") as fh:
        fh.seek(start)
        data = fh.read(end - start + 1)
    res = HttpResponse(data, status=206, content_type=content_type)
    res["Content-Range"] = f"bytes {start}-{end}/{size}"
    res["Accept-Ranges"] = "bytes"
    return res
