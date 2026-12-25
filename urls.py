

from .views import simulate_traffic, ambulance_priority, traffic_analytics, traffic_history
from django.urls import path, include
from rest_framework.routers import DefaultRouter

from .views import (
    TrafficSnapshotViewSet,
    TrafficEventViewSet,
    TrafficSignalViewSet,
    IncidentViewSet,
)

router = DefaultRouter()

router.register(
    'snapshots',
    TrafficSnapshotViewSet,
    basename='traffic-snapshot'
)

router.register(
    'events',
    TrafficEventViewSet,
    basename='traffic-event'
)

router.register(
    'signals',
    TrafficSignalViewSet,
    basename='traffic-signal'
)

router.register(
    'incidents',
    IncidentViewSet,
    basename='incident'
)

urlpatterns = [
    path('', include(router.urls)),
    path('simulate/', simulate_traffic, name='simulate-traffic'),
    path('ambulance/', ambulance_priority, name='ambulance-priority'),
    path('analytics/', traffic_analytics, name='traffic-analytics'),
    path('history/', traffic_history, name='traffic-history'),
]
