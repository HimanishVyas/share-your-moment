"""Input validation. Output is built by hand in views.py so nothing private leaks by accident."""

from rest_framework import serializers

from .models import Moment


class LatLng(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lng = serializers.FloatField(min_value=-180, max_value=180)


class NewMoment(serializers.Serializer):
    mode = serializers.ChoiceField(choices=Moment.Mode.choices)
    title = serializers.CharField(max_length=80, trim_whitespace=True)
    media = serializers.ChoiceField(choices=Moment.Media.choices, default=Moment.Media.AUDIO)
    radiusM = serializers.IntegerField(min_value=50, max_value=5000, required=False)
    anonymous = serializers.BooleanField(default=True)
    location = LatLng(required=False)

    def validate(self, data):
        if data["mode"] == Moment.Mode.NEARBY:
            missing = {k: "Required for a nearby Moment" for k in ("radiusM", "location") if k not in data}
            if missing:
                raise serializers.ValidationError(missing)
        return data


class UpdateMoment(serializers.Serializer):
    media = serializers.ChoiceField(choices=Moment.Media.choices, required=False)
    title = serializers.CharField(max_length=80, trim_whitespace=True, required=False)


class OptionalLocation(serializers.Serializer):
    location = LatLng(required=False)


class DevUser(serializers.Serializer):
    name = serializers.CharField(max_length=60, trim_whitespace=True)
