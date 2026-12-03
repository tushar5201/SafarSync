import logging
import re

from schemas.hotel import (
    HotelRecommendation,
    HotelRecommendations,
)
from schemas.planner import TripRequirements
from .currency import convert_to_inr
from .date_utils import calculate_trip_dates
from .serpapi_client import SerpApiError, serp_search
from .trip_math import (
    PEOPLE_PER_ROOM,
    hotel_cap_per_room_night,
    nights_of,
    rooms_for,
    travellers_of,
)

logger = logging.getLogger(__name__)


class HotelSearchError(RuntimeError):
    """Raised when live hotel data cannot be fetched.

    ``recoverable`` errors (provider outage, quota, no results) are answered
    with clearly-labelled estimates instead of failing the whole plan.
    """

    def __init__(self, message: str, *, recoverable: bool = False):
        super().__init__(message)
        self.recoverable = recoverable


def _to_float(value, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        match = re.search(r"(\d+(?:\.\d+)?)", str(value or ""))
        return float(match.group(1)) if match else default


def _property_price(property_data: dict) -> float:
    rate = property_data.get("rate_per_night", {}) or {}
    price = _to_float(rate.get("extracted_lowest") or 0)
    if not price:
        price = _to_float(rate.get("extracted_before_taxes_fees") or 0)
    if not price:
        # Some responses only provide a display string such as "₹4,500".
        price = _to_float(rate.get("lowest") or 0)
    return price


def _is_explicit_hostel_request(trip_requirements: TripRequirements | None) -> bool:
    if not trip_requirements:
        return False

    style = (trip_requirements.travel_style or "").lower()
    accommodation = ""
    if trip_requirements.preferences:
        accommodation = (
            trip_requirements.preferences.accommodation_type or ""
        ).lower()

    keywords = ("hostel", "dorm", "backpack")
    return any(k in style for k in keywords) or any(k in accommodation for k in keywords)


def convert_property(
    property_data: dict,
    default_currency: str = "INR",
) -> HotelRecommendation:
    nearby_places = property_data.get("nearby_places") or []
    location = (
        nearby_places[0].get("name", "Unknown")
        if nearby_places and isinstance(nearby_places[0], dict)
        else "Unknown"
    )

    rate = property_data.get("rate_per_night", {}) or {}
    price = _to_float(rate.get("extracted_lowest") or 0)
    if not price:
        price = _to_float(rate.get("extracted_before_taxes_fees") or 0)

    price_text = str(rate.get("lowest") or "")
    if not price and price_text:
        price = _to_float(price_text)

    if price_text.startswith("$"):
        detected_currency = "USD"
    elif price_text.startswith("₹") or "\u20b9" in price_text:
        detected_currency = "INR"
    elif price_text.startswith("€"):
        detected_currency = "EUR"
    elif price_text.startswith("£"):
        detected_currency = "GBP"
    elif price_text.startswith("AED"):
        detected_currency = "AED"
    else:
        detected_currency = default_currency

    if detected_currency != "INR":
        price = convert_to_inr(price, detected_currency)

    images = property_data.get("images") or []
    image_url = None
    if images and isinstance(images[0], dict):
        image_url = images[0].get("thumbnail")

    hotel_class = property_data.get("hotel_class")
    if hotel_class is not None:
        hotel_class = str(hotel_class)

    amenities = property_data.get("amenities") or []
    amenities = [str(a) for a in amenities if a]

    return HotelRecommendation(
        name=property_data.get("name") or "Unknown",
        location=location,
        price_per_night=float(price),
        currency="INR",
        booking_url=property_data.get("link"),
        rating=_to_float(property_data.get("overall_rating") or 0),
        hotel_class=hotel_class,
        image_url=image_url,
        amenities=amenities,
    )


def parse_hotels(
    raw_response: dict,
    trip_requirements: TripRequirements = None,
    default_currency: str = "INR",
    max_price_per_night: int = None,
) -> HotelRecommendations:
    properties = raw_response.get("properties") or []

    # An explicit hostel/dorm request always wins, regardless of budget.
    explicit_hostel = _is_explicit_hostel_request(trip_requirements)

    style = (
        (trip_requirements.travel_style or "").lower()
        if trip_requirements
        else ""
    )
    budget_style = any(
        keyword in style
        for keyword in ("budget", "backpack", "hostel", "dorm")
    )

    is_budget = explicit_hostel or budget_style
    if not is_budget and max_price_per_night:
        if default_currency == "INR":
            is_budget = max_price_per_night <= 2500
        else:
            is_budget = max_price_per_night <= 35

    filtered_properties = []
    for property_data in properties:
        price = _property_price(property_data)
        if price <= 0:
            continue

        # Enforce the budget with a small grace margin for taxes/fees.
        if max_price_per_night and max_price_per_night > 0:
            if price > max_price_per_night * 1.15:
                continue

        name = (property_data.get("name") or "").lower()
        prop_type = (property_data.get("type") or "").lower()

        if not is_budget:
            non_hotel_keywords = [
                "hostel", "zostel", "backpack", "apartment", "homestay",
                "home stay", "guest house", "guesthouse", "villa", "cottage",
                "rented", "rental", "residence", "service apartment", "room stay",
            ]
            if any(kw in name for kw in non_hotel_keywords) or any(
                kw in prop_type for kw in non_hotel_keywords
            ):
                continue

            # Filter out abnormally low dorm rates when standard hotels are expected.
            if default_currency == "INR" and price < 1500:
                continue
            if default_currency == "USD" and price < 25:
                continue

        filtered_properties.append(property_data)

    # An explicit hostel/dorm request should return hostels, not a luxury
    # resort that merely fits the budget.
    if explicit_hostel:
        hostel_keywords = ("hostel", "zostel", "dorm", "backpack")
        filtered_properties = [
            property_data
            for property_data in filtered_properties
            if any(
                keyword
                in (
                    f"{property_data.get('name', '')} "
                    f"{property_data.get('type', '')}"
                ).lower()
                for keyword in hostel_keywords
            )
        ]

    # If the budget filter removed everything, fall back to the cheapest real
    # properties so the user still sees options; the budget warning in the
    # final plan explains the shortfall.
    if not filtered_properties and not explicit_hostel:
        priced = [p for p in properties if _property_price(p) > 0]
        priced.sort(key=_property_price)
        filtered_properties = priced[:3]
        max_price_per_night = None  # sort by rating below

    if max_price_per_night and max_price_per_night > 0:
        def score_property(p):
            price = _property_price(p)
            rating = _to_float(p.get("overall_rating") or 0)
            budget_ratio = min(price / max_price_per_night, 1.0)
            if not is_budget and budget_ratio < 0.4:
                price_score = budget_ratio * 0.5
            else:
                price_score = budget_ratio
            return (rating * 2.0) + (price_score * 5.0)

        filtered_properties.sort(key=score_property, reverse=True)
    else:
        filtered_properties.sort(
            key=lambda p: _to_float(p.get("overall_rating") or 0),
            reverse=True,
        )

    hotels = [
        convert_property(property_data, default_currency=default_currency)
        for property_data in filtered_properties[:3]
    ]

    return HotelRecommendations(hotels=hotels)


def _provider_failure(exc: SerpApiError) -> HotelSearchError:
    if exc.kind == "no_results":
        return HotelSearchError(
            "No hotels were found for that destination and those dates.",
            recoverable=True,
        )
    return HotelSearchError(
        f"Live hotel prices are unavailable: {exc}.", recoverable=True
    )


def search_hotels(trip_requirements: TripRequirements) -> HotelRecommendations:
    if not trip_requirements.destination:
        raise HotelSearchError("A destination is required to search hotels.")

    check_in, check_out = calculate_trip_dates(
        trip_requirements.start_date,
        trip_requirements.end_date,
        trip_requirements.duration_days,
    )

    travellers = travellers_of(trip_requirements)
    max_price_per_night = hotel_cap_per_room_night(trip_requirements)

    search_query_parts = [trip_requirements.destination or ""]

    explicit_accommodation = ""
    if trip_requirements.preferences:
        explicit_accommodation = (
            trip_requirements.preferences.accommodation_type or ""
        ).strip()

    style = (trip_requirements.travel_style or "").lower()
    if explicit_accommodation:
        search_query_parts.append(explicit_accommodation)
    elif "luxury" in style:
        search_query_parts.append("luxury hotels resorts")
    elif "budget" in style or "backpack" in style or "hostel" in style:
        search_query_parts.append("budget hotels hostels")
    elif "resort" in style or "family" in style:
        search_query_parts.append("resorts")
    elif max_price_per_night and max_price_per_night <= 2500:
        search_query_parts.append("budget hotels")
    else:
        search_query_parts.append("hotels")

    search_query = " ".join(part for part in search_query_parts if part).strip()

    params = {
        "engine": "google_hotels",
        "q": search_query,
        "check_in_date": check_in,
        "check_out_date": check_out,
        # Prices are per ROOM per night, and the budget maths assumes two
        # guests per room, so we search for one room's occupancy. Sending the
        # whole group (e.g. 13 adults) makes Google Hotels fail or return
        # nothing.
        "adults": min(PEOPLE_PER_ROOM, travellers),
        "currency": "INR",
        "hl": "en",
        "gl": "in",
    }

    if max_price_per_night and max_price_per_night > 0:
        # Ask the provider for a slightly wider range; parse_hotels enforces
        # the real budget and relaxes it if nothing fits.
        params["max_price"] = int(max_price_per_night * 1.3)

    try:
        raw_response = serp_search(params, "hotel")
    except SerpApiError as exc:
        if exc.kind == "bad_request" and "max_price" in params:
            # Retry once without the price filter before giving up.
            params.pop("max_price")
            try:
                raw_response = serp_search(params, "hotel")
            except SerpApiError as retry_exc:
                raise _provider_failure(retry_exc) from retry_exc
        else:
            raise _provider_failure(exc) from exc

    if not (raw_response.get("properties") or []):
        raise HotelSearchError(
            "No hotels were found for that destination and those dates.",
            recoverable=True,
        )

    result = parse_hotels(
        raw_response,
        trip_requirements=trip_requirements,
        default_currency="INR",
        max_price_per_night=max_price_per_night,
    )

    if not result.hotels:
        raise HotelSearchError(
            "No matching hotels were found for that destination and those dates.",
            recoverable=True,
        )

    return result
