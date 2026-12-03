"""Shared trip arithmetic used by the search tools, fallback and critic.

Keeping this in one place guarantees hotels, flights, the critic and the UI all
agree on nights, rooms and per-traveller budgets.
"""

import math

from schemas.planner import TripRequirements
from .date_utils import calculate_trip_dates, trip_nights

PEOPLE_PER_ROOM = 2
HOTEL_BUDGET_SHARE = 0.5
FLIGHT_BUDGET_SHARE = 0.35


def travellers_of(trip: TripRequirements) -> int:
    return max(1, int(trip.travelers or 1))


def rooms_for(travellers: int) -> int:
    return max(1, math.ceil(max(1, travellers) / PEOPLE_PER_ROOM))


def nights_of(trip: TripRequirements) -> int:
    check_in, check_out = calculate_trip_dates(
        trip.start_date, trip.end_date, trip.duration_days
    )
    return trip_nights(check_in, check_out)


def hotel_cap_per_room_night(trip: TripRequirements) -> int | None:
    if not trip.budget or trip.budget <= 0:
        return None
    nights = nights_of(trip)
    rooms = rooms_for(travellers_of(trip))
    return max(1, int((trip.budget * HOTEL_BUDGET_SHARE) / (nights * rooms)))


def flight_cap_per_traveller(trip: TripRequirements) -> int | None:
    if not trip.budget or trip.budget <= 0:
        return None
    return max(1, int((trip.budget * FLIGHT_BUDGET_SHARE) / travellers_of(trip)))
