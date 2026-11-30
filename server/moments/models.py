import uuid

from django.db import models


class Member(models.Model):
    """An app user. Dev-only sign-up for now (name only)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=60)
    handle = models.CharField(max_length=30, unique=True, null=True, blank=True)
    bio = models.CharField(max_length=150, blank=True, default="")
    # Index into the app's avatar palette, so everyone gets a colourful default avatar.
    avatar_hue = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class Follow(models.Model):
    follower = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="following_set")
    target = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="follower_set")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["follower", "target"], name="unique_follow")]


class Moment(models.Model):
    class Mode(models.TextChoices):
        NEARBY = "nearby"
        FOLLOWERS = "followers"

    class Media(models.TextChoices):
        """What the broadcaster is sharing right now. One Moment can move between these."""

        AUDIO = "audio"
        VOICE = "voice"
        CAMERA = "camera"
        IMAGE = "image"
        VIDEO = "video"
        SCREEN = "screen"
        # Listen-along radio: a YouTube/Spotify track or the host's own music file, played in sync.
        RADIO = "radio"

    class Status(models.TextChoices):
        LIVE = "live"
        ENDED = "ended"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    broadcaster = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="moments")
    title = models.CharField(max_length=80)
    mode = models.CharField(max_length=10, choices=Mode.choices)
    media = models.CharField(max_length=10, choices=Media.choices, default=Media.AUDIO)
    radius_m = models.PositiveIntegerField(null=True, blank=True, help_text="Nearby mode only")
    anonymous = models.BooleanField(default=False)
    alias = models.CharField(max_length=40, help_text="Name shown for the broadcaster when anonymous")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.LIVE, db_index=True)
    # Exact location, kept only while the Moment is live and never sent to other users. Wiped on end.
    lat = models.FloatField(null=True, blank=True)
    lng = models.FloatField(null=True, blank=True)
    started_at = models.DateTimeField()
    last_seen_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)
    # Counters the host app reports, only used for the broadcaster's own summary card.
    peak_listeners = models.PositiveIntegerField(default=0)
    reaction_count = models.PositiveIntegerField(default=0)
    # What the radio is playing: {provider, ref, title, author, thumb, positionMs, playing, updatedAt}.
    now_playing = models.JSONField(null=True, blank=True)


class Participant(models.Model):
    """
    Someone who joined a Moment. The alias is their name inside the room, so
    listeners are anonymous to each other too. Joining is also the only way to
    earn the right to send a connection request.
    """

    moment = models.ForeignKey(Moment, on_delete=models.CASCADE, related_name="participants")
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    alias = models.CharField(max_length=40)
    joined_at = models.DateTimeField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["moment", "member"], name="unique_participant")]


class ConnectionRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending"
        ACCEPTED = "accepted"
        IGNORED = "ignored"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    moment = models.ForeignKey(Moment, on_delete=models.CASCADE, related_name="connection_requests")
    sender = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="sent_requests")
    recipient = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="received_requests")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField()
    decided_at = models.DateTimeField(null=True, blank=True)


class MomentPhoto(models.Model):
    """
    A photo the broadcaster shared into a live Moment. It is only reachable by its
    secret key (handed to people in the room) and is deleted when the Moment ends,
    unless the broadcaster tapped Keep, which moves it to their private archive.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    moment = models.ForeignKey(Moment, on_delete=models.CASCADE, related_name="photos")
    file = models.CharField(max_length=200, help_text="Path under MEDIA_ROOT")
    key = models.CharField(max_length=64)
    created_at = models.DateTimeField()


class ArchiveItem(models.Model):
    """
    The broadcaster's private archive. Only ever things the broadcaster chose to keep
    (a photo they shared, or a summary card of the Moment). Never the live stream,
    never anything from listeners. Only the owner can see it, and it is deleted after
    a fixed retention period.
    """

    class Kind(models.TextChoices):
        PHOTO = "photo"
        SUMMARY = "summary"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="archive")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    # Set while the source Moment's photo still exists, so Keep can be undone during the Moment.
    photo = models.OneToOneField(MomentPhoto, on_delete=models.SET_NULL, null=True, blank=True, related_name="archived")
    file = models.CharField(max_length=200, blank=True, default="")
    key = models.CharField(max_length=64, blank=True, default="")
    moment_title = models.CharField(max_length=80)
    moment_mode = models.CharField(max_length=10)
    moment_started_at = models.DateTimeField()
    duration_s = models.PositiveIntegerField(default=0)
    peak_listeners = models.PositiveIntegerField(default=0)
    reaction_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField()
    expires_at = models.DateTimeField(db_index=True)


class MomentTrack(models.Model):
    """
    A music file the broadcaster uploaded to play on their radio. The broadcaster
    confirms they have the right to share it. Reachable only by its secret key while
    the Moment is live, and deleted when the Moment ends. Never kept in the archive.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    moment = models.ForeignKey(Moment, on_delete=models.CASCADE, related_name="tracks")
    file = models.CharField(max_length=200)
    key = models.CharField(max_length=64)
    title = models.CharField(max_length=120)
    content_type = models.CharField(max_length=40)
    created_at = models.DateTimeField()
