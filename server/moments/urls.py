from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health),
    path("dev/users", views.dev_users),
    path("me", views.me),
    path("me/archive", views.archive),
    path("me/archive/<uuid:item_id>", views.archive_item),
    path("members/<uuid:member_id>", views.member_profile),
    path("moments/<uuid:moment_id>/photos", views.moment_photos),
    path("moments/<uuid:moment_id>/photos/<uuid:photo_id>/keep", views.keep_photo),
    path("moments/<uuid:moment_id>/now-playing", views.now_playing),
    path("moments/<uuid:moment_id>/tracks", views.moment_tracks),
    path("files/<str:kind>/<uuid:obj_id>/<str:key>", views.serve_file),
    path("moments", views.start_moment),
    path("moments/live", views.my_live_moment),
    path("moments/discover", views.discover),
    path("moments/<uuid:moment_id>", views.update_moment),
    path("moments/<uuid:moment_id>/host-token", views.moment_host_token),
    path("moments/<uuid:moment_id>/heartbeat", views.heartbeat),
    path("moments/<uuid:moment_id>/end", views.end),
    path("moments/<uuid:moment_id>/join", views.join),
    path("moments/<uuid:moment_id>/connect", views.connect),
    path("connections/incoming", views.incoming),
    path("connections/outgoing", views.outgoing),
    path("connections/<uuid:request_id>/accept", views.accept),
    path("connections/<uuid:request_id>/ignore", views.ignore),
    path("me/followers", views.followers),
    path("me/following", views.following),
    path("me/followers/<uuid:member_id>", views.remove_follower),
    path("me/following/<uuid:member_id>", views.unfollow),
]
