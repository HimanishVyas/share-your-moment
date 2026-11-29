"""
Everything the API needs from LiveKit. LiveKit is the SFU that carries the live
audio/video; this server only decides who may join and hands out short-lived tokens.

NO RECORDINGS: this server never calls LiveKit Egress, and tokens never carry
the room_record grant. That is how "Moments disappear" is enforced.
"""

import asyncio
import logging
import threading
from datetime import timedelta
from functools import cache

from django.conf import settings
from livekit import api

log = logging.getLogger(__name__)


class LiveKitMedia:
    def __init__(self, url: str, api_key: str, api_secret: str):
        self.url = url
        self.api_key = api_key
        self.api_secret = api_secret

    def token(self, *, room: str, identity: str, name: str, can_publish: bool) -> str:
        grants = api.VideoGrants(
            room=room,
            room_join=True,
            can_subscribe=True,
            can_publish=can_publish,
            # Listeners can still send reactions over the data channel.
            can_publish_data=True,
            room_record=False,
        )
        return (
            api.AccessToken(self.api_key, self.api_secret)
            .with_identity(identity)
            .with_name(name)
            .with_ttl(timedelta(hours=2))
            .with_grants(grants)
            .to_jwt()
        )

    def close_room(self, room: str) -> None:
        """Kick everyone out and close the room. Fire and forget: the request doesn't wait on LiveKit."""

        async def run():
            lk = api.LiveKitAPI(self.url.replace("ws", "http", 1), self.api_key, self.api_secret)
            try:
                await lk.room.delete_room(api.DeleteRoomRequest(room=room))
            except Exception:  # noqa: BLE001 - the room may never have been created
                log.debug("delete_room(%s) failed", room, exc_info=True)
            finally:
                await lk.aclose()

        threading.Thread(target=lambda: asyncio.run(run()), daemon=True).start()


@cache
def get_media() -> LiveKitMedia:
    return LiveKitMedia(settings.LIVEKIT_URL, settings.LIVEKIT_API_KEY, settings.LIVEKIT_API_SECRET)
