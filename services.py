
import random

from .models import TrafficSnapshot, TrafficSignal, TrafficEvent


DIRECTIONS = ("north", "south", "east", "west")


def generate_vehicle_counts():
    """
    Generate simulated vehicle counts
    for all four directions.
    """

    counts = {}

    for direction in DIRECTIONS:
        counts[f"{direction}_count"] = random.randint(5, 80)

    return counts


def predict_congestion(counts):
    """
    Estimate congestion level based on
    the total number of vehicles.
    """

    total = sum(counts.values())

    if total < 100:
        return "Low"

    elif total < 180:
        return "Moderate"

    else:
        return "High"


def create_traffic_snapshot():
    counts = generate_vehicle_counts()

    congestion_level = predict_congestion(counts)

    snapshot = TrafficSnapshot.objects.create(
        **counts,
        congestion_level=congestion_level
    )

    signal_status = update_traffic_signals(counts)

    if congestion_level == "High":

        busiest_direction = max(
            DIRECTIONS,
            key=lambda direction: counts[f"{direction}_count"]
        )

        TrafficEvent.objects.create(
            event_type="congestion",
            direction=busiest_direction,
            description=f"High traffic congestion detected on {busiest_direction} road."
        )

    return snapshot

def update_traffic_signals(counts):
    priority_direction = max(
        DIRECTIONS,
        key=lambda direction: counts[f"{direction}_count"]
    )

    signal_status = {}

    for direction in DIRECTIONS:
        signal, created = TrafficSignal.objects.get_or_create(
            direction=direction
        )

        previous_color = signal.color

        if direction == priority_direction:
            new_color = "green"
            signal.is_priority = True
        else:
            new_color = "red"
            signal.is_priority = False

        signal.color = new_color
        signal.save()

        # Create an event only when an existing signal changes color.
        if not created and previous_color != new_color:
            TrafficEvent.objects.create(
                event_type="signal_changed",
                direction=direction,
                description=(
                    f"Traffic signal changed from "
                    f"{previous_color} to {new_color}."
                )
            )

        signal_status[direction] = signal.color

    return signal_status

def activate_ambulance_priority(direction):
    """
    Give green signal to the ambulance direction
    and red signals to all other directions.
    """

    if direction not in DIRECTIONS:
        raise ValueError("Invalid traffic direction")

    signal_status = {}

    for road in DIRECTIONS:

        signal, created = TrafficSignal.objects.get_or_create(
            direction=road
        )

        if road == direction:
            signal.color = "green"
            signal.is_priority = True

        else:
            signal.color = "red"
            signal.is_priority = False

        signal.save()

        signal_status[road] = signal.color

    TrafficEvent.objects.create(
        event_type="ambulance",
        direction=direction,
        description=f"Ambulance priority activated for {direction} road."
    )

    return signal_status




