
from django.contrib import admin
from .models import (
    TrafficSnapshot,
    TrafficEvent,
    TrafficSignal,
    Incident,
)

@admin.register(TrafficSnapshot)
class TrafficSnapshotAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'north_count',
        'south_count',
        'east_count',
        'west_count',
        'congestion_level',
        'captured_at',
    )

    list_filter = ('congestion_level', 'captured_at')
    ordering = ('-captured_at',)

@admin.register(TrafficEvent)
class TrafficEventAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'event_type',
        'direction',
        'created_at',
    )

    list_filter = ('event_type', 'direction', 'created_at')
    search_fields = ('description',)
    ordering = ('-created_at',)

@admin.register(TrafficSignal)
class TrafficSignalAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'direction',
        'color',
        'is_priority',
        'updated_at',
    )

    list_filter = ('color', 'is_priority')
    ordering = ('direction',)

@admin.register(Incident)
class IncidentAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'incident_type',
        'direction',
        'severity',
        'status',
        'reported_at',
    )

    list_filter = ('incident_type', 'severity', 'status')
    search_fields = ('description',)
    ordering = ('-reported_at',)