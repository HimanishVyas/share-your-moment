from django.http import HttpResponse


class DevCorsMiddleware:
    """
    DEBUG only (see settings): lets the Expo web preview on another port call the API.
    Real deployments should list allowed origins explicitly (e.g. django-cors-headers).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        res = HttpResponse(status=204) if request.method == "OPTIONS" else self.get_response(request)
        res["Access-Control-Allow-Origin"] = "*"
        res["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        res["Access-Control-Allow-Headers"] = "content-type, x-user-id, range"
        return res
