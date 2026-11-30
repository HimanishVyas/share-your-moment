import uuid

from django.conf import settings

from .errors import HttpError
from .models import Member


def current_member(request) -> Member:
    """
    DEV-ONLY auth: the caller says who they are in the x-user-id header.
    Replace with real sign-in (phone OTP / Apple / Google) before any pilot.
    """
    if not settings.DEV_AUTH:
        raise HttpError(501, "Real sign-in is not built yet")
    raw = request.headers.get("x-user-id")
    try:
        member = Member.objects.filter(id=uuid.UUID(raw)).first() if raw else None
    except ValueError:
        member = None
    if member is None:
        raise HttpError(401, "Unknown user. Send x-user-id.")
    return member
