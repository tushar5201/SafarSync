"""Clearly-labelled estimates used when live hotel/flight/train data is unavailable.

These are NOT live prices. Every entry is flagged ``is_estimate=True`` and links
to a real search page so the user can check actual rates. The goal is that a
SerpAPI outage, an exhausted free quota or an unsupported route never leaves the
user with an empty plan.
"""

from urllib.parse import quote_plus

from schemas.flight import FlightRecommendation, FlightRecommendations
from schemas.hotel import HotelRecommendation, HotelRecommendations
from schemas.train import TrainRecommendation, TrainRecommendations
from schemas.planner import TripRequirements
from .date_utils import calculate_trip_dates
from .flight_search import get_airport_code
from .train_search import get_station_info
from .trip_math import (
    flight_cap_per_traveller,
    hotel_cap_per_room_night,
    rooms_for,
    travellers_of,
)

ESTIMATE_NOTE = "Estimated rate - live prices unavailable, verify before booking"

# Neighbourhoods that suit the most common trip styles.
AREA_HINTS = {
    "goa": {
        "nightlife": "Calangute / Baga / Candolim (North Goa nightlife belt)",
        "default": "North Goa (Calangute / Candolim)",
    },
}

NIGHTLIFE_WORDS = ("club", "party", "nightlife", "night life", "bachelor", "pub")

INDIAN_AIRPORTS = {
    "BOM", "DEL", "GOI", "GOX", "BLR", "HYD", "MAA", "CCU", "PNQ", "AMD", "JAI",
    "COK", "KUU", "SLV", "DHM", "IXL", "SXR", "IXJ", "ATQ", "IXC", "DED", "PGH",
    "UDR", "JDH", "JSA", "BKB", "KQH", "VNS", "AGR", "LKO", "PAT", "BHO", "IDR",
    "NAG", "STV", "BDQ", "RAJ", "IXU", "ISK", "CJB", "IXM", "TRZ", "TRV", "IXE",
    "MYQ", "VTZ", "BBI", "GAU", "SHL", "IMF", "IXZ", "PNY", "TIR", "VGA", "IXR",
    "RPR", "JLR", "GWL", "HJR", "IXB", "BHU", "JGA", "DIU", "NMB", "KLH", "IXG",
    "HBX",
}

DOMESTIC_ROUND_TRIP_ESTIMATE = 7000.0
INTERNATIONAL_ROUND_TRIP_ESTIMATE = 45000.0

HOTEL_TIERS = (
    ("Budget stays", 1800.0),
    ("Mid-range hotels", 3000.0),
    ("Comfort hotels & resorts", 5000.0),
)


def _is_nightlife(trip: TripRequirements) -> bool:
    text = " ".join(
        [trip.travel_style or ""] + list(trip.interests or []) + list(trip.special_requests or [])
    ).lower()
    return any(word in text for word in NIGHTLIFE_WORDS)


def _area_for(trip: TripRequirements) -> str:
    destination = (trip.destination or "your destination").strip()
    hints = AREA_HINTS.get(destination.lower())
    if not hints:
        return destination
    return hints["nightlife"] if _is_nightlife(trip) else hints["default"]


def booking_search_url(trip: TripRequirements) -> str:
    check_in, check_out = calculate_trip_dates(
        trip.start_date, trip.end_date, trip.duration_days
    )
    travellers = travellers_of(trip)
    return (
        "https://www.booking.com/searchresults.html"
        f"?ss={quote_plus(trip.destination or '')}"
        f"&checkin={check_in}&checkout={check_out}"
        f"&group_adults={travellers}&no_rooms={rooms_for(travellers)}"
    )


def flights_search_url(trip: TripRequirements) -> str:
    check_in, check_out = calculate_trip_dates(
        trip.start_date, trip.end_date, trip.duration_days
    )
    dep = get_airport_code(trip.departure) or trip.departure or ""
    arr = get_airport_code(trip.destination) or trip.destination or ""
    query = f"Flights from {dep} to {arr} on {check_in} through {check_out}"
    return f"https://www.google.com/travel/flights?q={quote_plus(query)}"


def estimate_hotels(trip: TripRequirements) -> HotelRecommendations:
    cap = hotel_cap_per_room_night(trip)
    area = _area_for(trip)
    url = booking_search_url(trip)

    tiers = [(label, price) for label, price in HOTEL_TIERS if not cap or price <= cap * 1.15]
    if not tiers:
        tiers = [(HOTEL_TIERS[0][0], min(HOTEL_TIERS[0][1], float(cap or HOTEL_TIERS[0][1])))]

    hotels = [
        HotelRecommendation(
            name=f"{label} in {area}",
            location=area,
            price_per_night=price,
            currency="INR",
            booking_url=url,
            rating=0.0,
            hotel_class=None,
            image_url=None,
            amenities=[ESTIMATE_NOTE],
            is_estimate=True,
        )
        for label, price in tiers[:3]
    ]
    return HotelRecommendations(hotels=hotels)


def estimate_flights(trip: TripRequirements) -> FlightRecommendations:
    dep_code = get_airport_code(trip.departure) or (trip.departure or "?")
    arr_code = get_airport_code(trip.destination) or (trip.destination or "?")
    travellers = travellers_of(trip)

    domestic = dep_code in INDIAN_AIRPORTS and arr_code in INDIAN_AIRPORTS
    per_traveller = (
        DOMESTIC_ROUND_TRIP_ESTIMATE if domestic else INTERNATIONAL_ROUND_TRIP_ESTIMATE
    )

    return FlightRecommendations(
        flights=[
            FlightRecommendation(
                airline="Estimated round-trip fare (live fares unavailable)",
                flight_number="N/A",
                departure_airport=str(dep_code),
                arrival_airport=str(arr_code),
                departure_time=None,
                arrival_time=None,
                duration="N/A",
                price=per_traveller,
                price_total=per_traveller * travellers,
                currency="INR",
                stops=0,
                is_estimate=True,
            )
        ]
    )


def estimate_notice(kind: str, reason: str, trip: TripRequirements) -> str:
    """User-facing note shown in the plan's tips."""
    reason = (reason or "").strip().rstrip(".")
    if kind == "hotel":
        return (
            f"{reason}. The hotel rates shown are rough estimates, not live prices. "
            f"Check real availability here: {booking_search_url(trip)}"
        )
    if kind == "train":
        return (
            f"{reason}. The train fares shown are rough estimates, not live prices. "
            f"Check real fares & availability here: {train_search_url(trip)}"
        )
    return (
        f"{reason}. The flight fare shown is a rough estimate, not a live price. "
        f"Check real fares here: {flights_search_url(trip)}"
    )


# ============================================================
# TRAIN FALLBACKS
# ============================================================

def train_search_url(trip: TripRequirements) -> str:
    """Build IRCTC search URL for fallback."""
    check_in, _ = calculate_trip_dates(
        trip.start_date, trip.end_date, trip.duration_days
    )
    travellers = travellers_of(trip)

    orig_info = get_station_info(trip.departure)
    dest_info = get_station_info(trip.destination)

    orig_code = orig_info["code"] if orig_info else (trip.departure or "").upper()[:5]
    dest_code = dest_info["code"] if dest_info else (trip.destination or "").upper()[:5]

    return (
        f"https://www.irctc.co.in/nget/train-search"
        f"?origin={quote_plus(orig_code)}"
        f"&destination={quote_plus(dest_code)}"
        f"&journeyDate={check_in}"
        f"&group_adults={travellers}"
    )


def estimate_trains(trip: TripRequirements) -> TrainRecommendations:
    """Fallback train estimates when live search fails.

    Since train_search.py already returns estimates, this is a simplified
    version that creates generic class-based estimates.
    """
    from tools.train_search import (
        calculate_distance_km, estimate_fare, estimate_duration,
        DEFAULT_CLASSES, get_station_info
    )

    distance_km = calculate_distance_km(trip.departure, trip.destination) or 1000
    travellers = travellers_of(trip)

    orig_info = get_station_info(trip.departure)
    dest_info = get_station_info(trip.destination)

    orig_name = orig_info["name"] if orig_info else (trip.departure or "Origin")
    dest_name = dest_info["name"] if dest_info else (trip.destination or "Destination")
    orig_code = orig_info["code"] if orig_info else "?"
    dest_code = dest_info["code"] if dest_info else "?"

    duration_str = estimate_duration(distance_km)
    booking_url = train_search_url(trip)

    class_names = {
        "SL": f"Sleeper Class ({orig_code}-{dest_code})",
        "3AC": f"3AC Express ({orig_code}-{dest_code})",
        "2AC": f"2AC Express ({orig_code}-{dest_code})",
        "1AC": f"1AC Premium ({orig_code}-{dest_code})",
    }

    trains = []
    for travel_class in DEFAULT_CLASSES:
        price = estimate_fare(distance_km, travel_class)
        trains.append(TrainRecommendation(
            name=class_names.get(travel_class, f"{travel_class} Class"),
            train_number="EST",
            departure_station=orig_name,
            arrival_station=dest_name,
            departure_time="N/A (varies by train)",
            arrival_time="N/A (varies by train)",
            duration=duration_str,
            travel_class=travel_class,
            price=price,
            price_total=round(price * travellers, 2),
            currency="INR",
            is_estimate=True,
            booking_url=booking_url,
        ))

    return TrainRecommendations(trains=trains)
