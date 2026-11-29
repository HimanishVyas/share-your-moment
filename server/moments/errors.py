from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_handler


class HttpError(exceptions.APIException):
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        super().__init__(message)


def _issues(detail, path=""):
    if isinstance(detail, dict):
        for k, v in detail.items():
            yield from _issues(v, f"{path}.{k}" if path else str(k))
    elif isinstance(detail, list):
        for v in detail:
            yield from _issues(v, path)
    else:
        yield {"path": path, "message": str(detail)}


def exception_handler(exc, context):
    """Every error is `{ "error": "..." }`, which is what the app shows."""
    if isinstance(exc, exceptions.ValidationError):
        return Response({"error": "Invalid input", "issues": list(_issues(exc.detail))}, status=status.HTTP_400_BAD_REQUEST)
    if isinstance(exc, exceptions.ParseError):
        return Response({"error": "Malformed JSON"}, status=status.HTTP_400_BAD_REQUEST)
    res = drf_handler(exc, context)
    if res is not None and isinstance(res.data, dict) and "detail" in res.data:
        res.data = {"error": str(res.data["detail"])}
    return res
