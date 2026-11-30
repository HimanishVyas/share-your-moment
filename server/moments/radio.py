"""
Listen-along radio. Nothing is re-broadcast: for YouTube and Spotify only the track
and play position are shared, and each listener plays it from the service itself.
"""

import json
import re
import urllib.parse
import urllib.request
from functools import lru_cache

YOUTUBE = re.compile(r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/)|youtu\.be/|music\.youtube\.com/watch\?(?:.*&)?v=)([A-Za-z0-9_-]{11})")
SPOTIFY = re.compile(r"(?:open\.spotify\.com/(?:intl-[a-z]{2}/)?track/|spotify:track:)([A-Za-z0-9]{22})")

AUDIO_TYPES = {
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/aac": ".aac",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/webm": ".webm",
    "audio/flac": ".flac",
}
EXT_TYPES = {ext: t for t, ext in AUDIO_TYPES.items()}


def parse_link(provider: str, link: str) -> str | None:
    """The YouTube video id or Spotify track id in a shared link, or None."""
    m = (YOUTUBE if provider == "youtube" else SPOTIFY).search(link or "")
    return m.group(1) if m else None


def canonical_url(provider: str, ref: str) -> str:
    return f"https://www.youtube.com/watch?v={ref}" if provider == "youtube" else f"https://open.spotify.com/track/{ref}"


@lru_cache(maxsize=512)
def oembed(provider: str, ref: str) -> dict:
    """Title, artist and artwork from the service's public oEmbed endpoint. Best effort: {} on any failure."""
    base = "https://www.youtube.com/oembed?format=json&url=" if provider == "youtube" else "https://open.spotify.com/oembed?url="
    try:
        with urllib.request.urlopen(base + urllib.parse.quote(canonical_url(provider, ref), safe=""), timeout=3) as r:
            data = json.loads(r.read().decode())
        return {"title": str(data.get("title", ""))[:150], "author": str(data.get("author_name", ""))[:100], "thumb": str(data.get("thumbnail_url", ""))[:300]}
    except Exception:  # noqa: BLE001
        return {}
