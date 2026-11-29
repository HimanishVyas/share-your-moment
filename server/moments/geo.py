import math

R = 6371e3


def haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance in metres between two (lat, lng) points."""
    lat1, lng1 = map(math.radians, a)
    lat2, lng2 = map(math.radians, b)
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def distance_bucket(m: float) -> str:
    """
    Turn an exact distance into a coarse label, so a listener can't walk around
    and triangulate where the broadcaster is sitting. The exact location never
    leaves the server.
    """
    if m <= 100:
        return "within 100 m"
    if m <= 250:
        return "within 250 m"
    if m <= 500:
        return "within 500 m"
    if m <= 1000:
        return "within 1 km"
    return f"within {math.ceil(m / 1000)} km"
