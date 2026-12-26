
from rest_framework import serializers

from .models import (
    TrafficSnapshot,
    TrafficEvent,
    TrafficSignal,
    Incident,
)


class TrafficSnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrafficSnapshot
        fields = '__all__'


class TrafficEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrafficEvent
        fields = '__all__'


class TrafficSignalSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrafficSignal
        fields = '__all__'


class IncidentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Incident
        fields = '__all__'