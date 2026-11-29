import uuid

from django.db import models


class Member(models.Model):
    """An app user. Dev-only sign-up for now (name only)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=60)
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
