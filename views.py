
from django.contrib.auth.decorators import login_required
from django.shortcuts import render
from rest_framework import status
from .services import create_traffic_snapshot, activate_ambulance_priority
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import viewsets
from django.db.models import Avg, Max, Sum

from .models import (
    TrafficSnapshot,
    TrafficEvent,
    TrafficSignal,
    Incident,
)

from .serializers import (
    TrafficSnapshotSerializer,
    TrafficEventSerializer,
    TrafficSignalSerializer,
    IncidentSerializer,
)


class TrafficSnapshotViewSet(viewsets.ModelViewSet):
    queryset = TrafficSnapshot.objects.all()
    serializer_class = TrafficSnapshotSerializer


class TrafficEventViewSet(viewsets.ModelViewSet):
    queryset = TrafficEvent.objects.all()
    serializer_class = TrafficEventSerializer


class TrafficSignalViewSet(viewsets.ModelViewSet):
    queryset = TrafficSignal.objects.all()
    serializer_class = TrafficSignalSerializer


class IncidentViewSet(viewsets.ModelViewSet):
    queryset = Incident.objects.all()
    serializer_class = IncidentSerializer

@api_view(['POST'])
def simulate_traffic(request):
    snapshot = create_traffic_snapshot()

    from .serializers import TrafficSnapshotSerializer

    serializer = TrafficSnapshotSerializer(snapshot)

    return Response(
        serializer.data,
        status=status.HTTP_201_CREATED
    )



@api_view(['POST'])
def ambulance_priority(request):
    direction = request.data.get('direction')

    if not direction:
        return Response(
            {"error": "Direction is required."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        signal_status = activate_ambulance_priority(direction)

    except ValueError as error:
        return Response(
            {"error": str(error)},
            status=status.HTTP_400_BAD_REQUEST
        )

    return Response(
        {
            "message": "Ambulance priority activated successfully.",
            "direction": direction,
            "signals": signal_status
        },
        status=status.HTTP_200_OK
    )

@api_view(['GET'])
def traffic_analytics(request):

    snapshots = TrafficSnapshot.objects.all()

    total_snapshots = snapshots.count()

    if total_snapshots == 0:
        return Response({
            "message": "No traffic data available."
        })

    total_vehicles = (
        snapshots.aggregate(
            total=Sum('north_count') +
                  Sum('south_count') +
                  Sum('east_count') +
                  Sum('west_count')
        )['total']
    )

    average_vehicles = (
        total_vehicles / total_snapshots
    )

    latest_snapshot = snapshots.first()

    peak_direction = max(
        {
            "north": latest_snapshot.north_count,
            "south": latest_snapshot.south_count,
            "east": latest_snapshot.east_count,
            "west": latest_snapshot.west_count,
        },
        key=lambda direction: {
            "north": latest_snapshot.north_count,
            "south": latest_snapshot.south_count,
            "east": latest_snapshot.east_count,
            "west": latest_snapshot.west_count,
        }[direction]
    )

    return Response({
        "total_snapshots": total_snapshots,
        "total_vehicles": total_vehicles,
        "average_vehicles_per_snapshot": round(average_vehicles, 2),
        "current_congestion": latest_snapshot.congestion_level,
        "peak_traffic_direction": peak_direction,
    })

@api_view(['GET'])
def traffic_history(request):

    snapshots = TrafficSnapshot.objects.all()[:20]

    serializer = TrafficSnapshotSerializer(
        snapshots,
        many=True
    )

    return Response({
        "total_records": snapshots.count(),
        "history": serializer.data
    })
# ==========================================
# SMARTFLOW DASHBOARD VIEW
# ==========================================
@login_required(login_url='login')
def dashboard(request):
    latest = TrafficSnapshot.objects.first()

    events = TrafficEvent.objects.all().order_by('-id')[:101]

    context = {
        "latest": latest,
        "events": events,
    }

    return render(
        request,
        "traffic/dashboard.html",
        context
    )




