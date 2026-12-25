
from django.db import models

class TrafficSnapshot(models.Model):

    north_count = models.PositiveIntegerField(default=0)
    south_count = models.PositiveIntegerField(default=0)
    east_count = models.PositiveIntegerField(default=0)
    west_count = models.PositiveIntegerField(default=0)

    congestion_level = models.CharField(
        max_length=20,
        default="Low"
    )

    captured_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-captured_at"]

    def __str__(self):
        return f"Traffic Snapshot - {self.captured_at}"

class TrafficEvent(models.Model):

    EVENT_TYPES = [
        ("vehicle_detected", "Vehicle Detected"),
        ("signal_changed", "Signal Changed"),
        ("congestion", "Traffic Congestion"),
        ("ambulance", "Ambulance Priority"),
        ("incident", "Traffic Incident"),
    ]

    event_type = models.CharField(
        max_length=30,
        choices=EVENT_TYPES
    )

    direction = models.CharField(max_length=20)

    description = models.TextField()

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.event_type} - {self.direction}"

class TrafficSignal(models.Model):

    DIRECTIONS = [
        ("north", "North"),
        ("south", "South"),
        ("east", "East"),
        ("west", "West"),
    ]

    SIGNAL_COLORS = [
        ("red", "Red"),
        ("yellow", "Yellow"),
        ("green", "Green"),
    ]

    direction = models.CharField(
        max_length=10,
        choices=DIRECTIONS,
        unique=True
    )

    color = models.CharField(
        max_length=10,
        choices=SIGNAL_COLORS,
        default="red"
    )

    is_priority = models.BooleanField(default=False)

    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.direction} - {self.color}"

class Incident(models.Model):

    INCIDENT_TYPES = [
        ("accident", "Accident"),
        ("vehicle_breakdown", "Vehicle Breakdown"),
        ("road_block", "Road Block"),
        ("emergency", "Emergency"),
    ]

    SEVERITY_LEVELS = [
        ("low", "Low"),
        ("medium", "Medium"),
        ("high", "High"),
        ("critical", "Critical"),
    ]

    STATUS_CHOICES = [
        ("reported", "Reported"),
        ("investigating", "Investigating"),
        ("resolved", "Resolved"),
    ]

    incident_type = models.CharField(
        max_length=30,
        choices=INCIDENT_TYPES
    )

    direction = models.CharField(max_length=20)

    description = models.TextField()

    severity = models.CharField(
        max_length=20,
        choices=SEVERITY_LEVELS,
        default="low"
    )

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="reported"
    )

    reported_at = models.DateTimeField(auto_now_add=True)

    resolved_at = models.DateTimeField(
        null=True,
        blank=True
    )

    class Meta:
        ordering = ["-reported_at"]

    def __str__(self):
        return f"{self.incident_type} - {self.severity}"