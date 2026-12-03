import logging
import re
from typing import Optional

from schemas.flight import (
    FlightRecommendation,
    FlightRecommendations,
)
from schemas.planner import TripRequirements
from .currency import convert_to_inr
from .date_utils import calculate_trip_dates
from .serpapi_client import SerpApiError, serp_search
from .trip_math import flight_cap_per_traveller, travellers_of

logger = logging.getLogger(__name__)


class FlightSearchError(RuntimeError):
    """Raised when live flight data cannot be fetched.

    ``recoverable`` errors (provider outage, quota, no results) are answered
    with clearly-labelled estimates instead of failing the whole plan.
    Non-recoverable errors (unknown airport) need the user's help.
    """

    def __init__(self, message: str, *, recoverable: bool = False):
        super().__init__(message)
        self.recoverable = recoverable


# ============================================================
# City -> Airport Code Mapping
# ============================================================
#
# Only well-known mappings live here. Anything that cannot be resolved is
# rejected instead of silently falling back to a random airport (the previous
# behaviour sent every unknown destination to Goa).

CITY_AIRPORT_CODES = {
    # India - major cities
    "mumbai": "BOM",
    "bombay": "BOM",
    "delhi": "DEL",
    "new delhi": "DEL",
    "goa": "GOI",
    "panaji": "GOI",
    "north goa": "GOI",
    "south goa": "GOI",
    "bangalore": "BLR",
    "bengaluru": "BLR",
    "hyderabad": "HYD",
    "chennai": "MAA",
    "madras": "MAA",
    "kolkata": "CCU",
    "calcutta": "CCU",
    "pune": "PNQ",
    "ahmedabad": "AMD",
    "jaipur": "JAI",
    "kochi": "COK",
    "cochin": "COK",
    "ernakulam": "COK",

    # India - leisure destinations
    "manali": "KUU",
    "kullu": "KUU",
    "shimla": "SLV",
    "dharamshala": "DHM",
    "kangra": "DHM",
    "leh": "IXL",
    "ladakh": "IXL",
    "srinagar": "SXR",
    "jammu": "IXJ",
    "amritsar": "ATQ",
    "chandigarh": "IXC",
    "dehradun": "DED",
    "rishikesh": "DED",
    "haridwar": "DED",
    "nainital": "PGH",
    "udaipur": "UDR",
    "jodhpur": "JDH",
    "jaisalmer": "JSA",
    "bikaner": "BKB",
    "ajmer": "KQH",
    "pushkar": "KQH",
    "abu": "UDR",
    "ambaji": "AMD",
    "mount abu": "UDR",
    "varanasi": "VNS",
    "banaras": "VNS",
    "agra": "AGR",
    "lucknow": "LKO",
    "patna": "PAT",
    "bhopal": "BHO",
    "indore": "IDR",
    "nagpur": "NAG",
    "surat": "STV",
    "vadodara": "BDQ",
    "rajkot": "RAJ",
    "aurangabad": "IXU",
    "nashik": "ISK",
    "coimbatore": "CJB",
    "madurai": "IXM",
    "trichy": "TRZ",
    "tiruchirappalli": "TRZ",
    "thiruvananthapuram": "TRV",
    "trivandrum": "TRV",
    "mangalore": "IXE",
    "mysore": "MYQ",
    "mysuru": "MYQ",
    "visakhapatnam": "VTZ",
    "vizag": "VTZ",
    "bhubaneswar": "BBI",
    "guwahati": "GAU",
    "shillong": "SHL",
    "imphal": "IMF",
    "port blair": "IXZ",
    "andaman": "IXZ",
    "pondicherry": "PNY",
    "puducherry": "PNY",
    "tirupati": "TIR",
    "vijayawada": "VGA",
    "ranchi": "IXR",
    "raipur": "RPR",
    "jabalpur": "JLR",
    "gwalior": "GWL",
    "khajuraho": "HJR",
    "leh ladakh": "IXL",
    "gandhinagar": "AMD",
    "bhavnagar": "BHU",
    "jamnagar": "JGA",
    "diu": "DIU",
    "daman": "NMB",
    "kolhapur": "KLH",
    "belgaum": "IXG",
    "belagavi": "IXG",
    "hubli": "HBX",
    "hubballi": "HBX",
    "dabolim": "GOI",
    "mopa": "GOX",

    # States / regions -> best gateway airport
    "kerala": "COK",
    "rajasthan": "JAI",
    "himachal": "KUU",
    "himachal pradesh": "KUU",
    "uttarakhand": "DED",
    "sikkim": "IXB",
    "bagdogra": "IXB",
    "darjeeling": "IXB",
    "northeast": "GAU",

    # International
    "dubai": "DXB",
    "abu dhabi": "AUH",
    "london": "LHR",
    "new york": "JFK",
    "tokyo": "HND",
    "osaka": "KIX",
    "paris": "CDG",
    "rome": "FCO",
    "venice": "VCE",
    "berlin": "BER",
    "singapore": "SIN",
    "bangkok": "BKK",
    "phuket": "HKT",
    "bali": "DPS",
    "zurich": "ZRH",
    "sydney": "SYD",
    "melbourne": "MEL",
    "toronto": "YYZ",
    "vancouver": "YVR",
    "istanbul": "IST",
    "moscow": "SVO",
    "hong kong": "HKG",
    "kuala lumpur": "KUL",
    "colombo": "CMB",
    "kathmandu": "KTM",
    "male": "MLE",
    "maldives": "MLE",
    "doha": "DOH",
    "riyadh": "RUH",
    "jeddah": "JED",
    "muscat": "MCT",
    "sharjah": "SHJ",
    "los angeles": "LAX",
    "san francisco": "SFO",
    "las vegas": "LAS",
    "chicago": "ORD",
    "boston": "BOS",
    "washington": "IAD",
    "seattle": "SEA",
    "amsterdam": "AMS",
    "frankfurt": "FRA",
    "munich": "MUC",
    "madrid": "MAD",
    "barcelona": "BCN",
    "lisbon": "LIS",
    "athens": "ATH",
    "cairo": "CAI",
    "cape town": "CPT",
    "johannesburg": "JNB",
    "nairobi": "NBO",
    "seoul": "ICN",
    "beijing": "PEK",
    "shanghai": "PVG",
    "taipei": "TPE",
    "manila": "MNL",
    "jakarta": "CGK",
    "ho chi minh": "SGN",
    "hanoi": "HAN",
    "auckland": "AKL",
    "mexico city": "MEX",
    "sao paulo": "GRU",
    "rio de janeiro": "GIG",
    "buenos aires": "EZE",
}

# Valid IATA codes we know about. A 3-letter input is accepted only when it is
# one of these codes, so "Leh" resolves to IXL instead of the invalid "LEH".
KNOWN_IATA_CODES = {code for code in CITY_AIRPORT_CODES.values()}


def _normalise_city(value: str) -> str:
    """Lowercase and strip common decorations from a city string."""
    cleaned = value.strip().lower()
    cleaned = re.split(r"[,/(|&]", cleaned, maxsplit=1)[0]
    cleaned = re.sub(r"\b(airport|airport code|city|india|the|and|temple|temples|shrine|shrines|place|places|dest|destinations)\b", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .-")
    return cleaned


def get_airport_code(city_or_code: str | None) -> Optional[str]:
    """Resolve a city name or IATA code to an airport code.

    Returns ``None`` when the value cannot be resolved. Callers must treat
    ``None`` as a hard error rather than guessing an airport.
    """
    if not city_or_code or not str(city_or_code).strip():
        return None

    raw = str(city_or_code).strip()
    normalised = _normalise_city(raw)

    # Prefer an explicit city-name match ("Leh" -> IXL, never "LEH").
    if normalised in CITY_AIRPORT_CODES:
        return CITY_AIRPORT_CODES[normalised]

    # Fallback: try each individual word ("abu and ambaji temples" -> "abu" -> UDR).
    for word in normalised.split():
        if word in CITY_AIRPORT_CODES:
            return CITY_AIRPORT_CODES[word]

    # Accept 3-letter input only when it is a known IATA code. This keeps
    # "BOM"/"bom" working while rejecting accidental codes like "XYZ".
    if (
        len(normalised) == 3
        and normalised.isalpha()
        and normalised.upper() in KNOWN_IATA_CODES
    ):
        return normalised.upper()

    # Tolerate "Goa (GOI)" style input.
    code_match = re.search(r"\b([A-Za-z]{3})\b", raw)
    if code_match and code_match.group(1).upper() in KNOWN_IATA_CODES:
        return code_match.group(1).upper()

    return None


# If the home airport has no flights, try these nearby airports (small cities
# often have no direct service on Google Flights).
NEARBY_AIRPORTS = {
    "STV": ["BOM", "AMD", "BDQ"],   # Surat
    "BDQ": ["AMD", "BOM"],          # Vadodara
    "RAJ": ["AMD", "BOM"],          # Rajkot
    "ISK": ["BOM", "PNQ"],          # Nashik
    "KUU": ["DEL", "IXC"],          # Kullu-Manali
    "DED": ["DEL"],                 # Dehradun
}


def convert_flight(
    flight_data: dict,
    default_currency: str = "INR",
    travelers: int = 1,
    searched_passengers: int = 1,
) -> FlightRecommendation:
    """Convert a raw SerpAPI google_flights result into our schema.

    The search is always run for ONE adult, so ``price`` is the per-traveller
    round-trip fare. The group total is simply ``price * travelers``. (Google
    Flights refuses more than 9 passengers, which used to break large groups.)
    """
    flights_list = flight_data.get("flights", [])
    first_segment = flights_list[0] if flights_list else {}
    last_segment = flights_list[-1] if flights_list else {}

    airline = first_segment.get("airline") or "Unknown Airline"
    flight_number = first_segment.get("flight_number") or "N/A"

    dep_info = first_segment.get("departure_airport", {}) or {}
    arr_info = last_segment.get("arrival_airport", {}) or {}

    departure_airport = dep_info.get("name") or dep_info.get("id") or "Unknown"
    arrival_airport = arr_info.get("name") or arr_info.get("id") or "Unknown"

    departure_time = dep_info.get("time") or "N/A"
    arrival_time = arr_info.get("time") or "N/A"

    duration_min = flight_data.get("total_duration") or 0
    if duration_min:
        duration_str = f"{duration_min // 60}h {duration_min % 60}m"
    else:
        duration_str = "N/A"

    raw_price = float(flight_data.get("price") or 0)
    price_inr = (
        convert_to_inr(raw_price, default_currency)
        if default_currency != "INR"
        else raw_price
    )

    searched = max(1, int(searched_passengers or 1))
    travellers = max(1, int(travelers or 1))
    per_traveller = round(price_inr / searched, 2)

    stops = max(0, len(flights_list) - 1)

    return FlightRecommendation(
        airline=airline,
        flight_number=flight_number,
        departure_airport=departure_airport,
        arrival_airport=arrival_airport,
        departure_time=departure_time,
        arrival_time=arrival_time,
        duration=duration_str,
        price=per_traveller,
        price_total=round(per_traveller * travellers, 2),
        currency="INR",
        stops=stops,
    )


def parse_flights(
    raw_response: dict,
    trip_requirements: TripRequirements = None,
    default_currency: str = "INR",
    max_flight_price: int = None,
    searched_passengers: int = 1,
) -> FlightRecommendations:
    """Parse ``best_flights``/``other_flights`` and return the top 3 options.

    ``max_flight_price`` is a **per-traveller** budget.
    """
    travellers = max(
        1, int((trip_requirements.travelers if trip_requirements else 1) or 1)
    )
    searched = max(1, int(searched_passengers or 1))

    all_flights = (raw_response.get("best_flights") or []) + (
        raw_response.get("other_flights") or []
    )

    valid_flights = [f for f in all_flights if float(f.get("price") or 0) > 0]
    valid_flights.sort(key=lambda x: float(x.get("price") or 0))

    def per_traveller(flight_data: dict) -> float:
        return float(flight_data.get("price") or 0) / searched

    filtered_flights = valid_flights
    if max_flight_price and max_flight_price > 0:
        within_budget = [
            f for f in valid_flights if per_traveller(f) <= max_flight_price * 1.15
        ]
        # If nothing fits, still return the cheapest options so the budget
        # warning can explain the shortfall instead of showing an empty list.
        if within_budget:
            filtered_flights = within_budget

    recommendations = [
        convert_flight(
            flight_data,
            default_currency=default_currency,
            travelers=travellers,
            searched_passengers=searched,
        )
        for flight_data in filtered_flights[:3]
    ]

    return FlightRecommendations(flights=recommendations)


def _provider_failure(exc: SerpApiError) -> FlightSearchError:
    if exc.kind == "no_results":
        return FlightSearchError(
            "No flights were found for that route and those dates.",
            recoverable=True,
        )
    return FlightSearchError(
        f"Live flight prices are unavailable: {exc}.", recoverable=True
    )


def search_flights(trip_requirements: TripRequirements) -> FlightRecommendations:
    """Search live flights for the trip requirements.

    Raises ``FlightSearchError``. Recoverable errors are turned into labelled
    estimates by the flight node; the others ask the user for a fix.
    """
    if not trip_requirements.destination:
        raise FlightSearchError("A destination is required to search flights.")

    departure_id = get_airport_code(trip_requirements.departure)
    arrival_id = get_airport_code(trip_requirements.destination)

    if not departure_id:
        raise FlightSearchError(
            f"Could not find an airport near departure city "
            f"'{trip_requirements.departure}'. Please specify the nearest airport code."
        )

    if not arrival_id:
        raise FlightSearchError(
            f"Could not find an airport near destination "
            f"'{trip_requirements.destination}'. Please specify the nearest airport code."
        )

    check_in, check_out = calculate_trip_dates(
        trip_requirements.start_date,
        trip_requirements.end_date,
        trip_requirements.duration_days,
    )

    travellers = travellers_of(trip_requirements)
    max_flight_price = flight_cap_per_traveller(trip_requirements)

    candidates = [departure_id] + [
        code for code in NEARBY_AIRPORTS.get(departure_id, []) if code != arrival_id
    ]

    last_error: FlightSearchError | None = None
    for origin in candidates:
        params = {
            "engine": "google_flights",
            "departure_id": origin,
            "arrival_id": arrival_id,
            "outbound_date": check_in,
            "return_date": check_out,
            "type": "1",  # Round trip
            # One adult: gives the per-person fare and avoids Google Flights'
            # 9-passenger limit. Totals are multiplied by group size below.
            "adults": 1,
            "currency": "INR",
            "hl": "en",
            "gl": "in",
        }

        try:
            raw_response = serp_search(params, "flight")
        except SerpApiError as exc:
            last_error = _provider_failure(exc)
            if exc.kind == "no_results":
                continue  # try the next nearby airport
            raise last_error from exc

        if not (
            (raw_response.get("best_flights") or [])
            or (raw_response.get("other_flights") or [])
        ):
            last_error = FlightSearchError(
                "No flights were found for that route and those dates.",
                recoverable=True,
            )
            continue

        result = parse_flights(
            raw_response,
            trip_requirements=trip_requirements,
            default_currency="INR",
            max_flight_price=max_flight_price,
            searched_passengers=1,
        )
        if origin != departure_id:
            logger.info(
                "No flights from %s; using nearby airport %s", departure_id, origin
            )
        return result

    raise last_error or FlightSearchError(
        "No flights were found for that route and those dates.", recoverable=True
    )
