from pydantic import BaseModel


class FlightRecommendation(BaseModel):

    airline: str

    flight_number: str

    departure_airport: str

    arrival_airport: str

    departure_time: str | None

    arrival_time: str | None

    duration: str

    # Price for ONE traveller, in INR.
    price: float

    # Total price for every traveller on the booking, in INR.
    price_total: float | None = None

    currency: str

    stops: int

    # True when live fares were unavailable and the price is a rough estimate.
    is_estimate: bool = False


class FlightRecommendations(BaseModel):

    flights: list[FlightRecommendation]
