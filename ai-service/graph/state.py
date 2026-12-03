from typing import TypedDict, Annotated
from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages
from schemas.planner import TripRequirements, ClarificationResponse
from schemas.hotel import HotelRecommendations
from schemas.flight import FlightRecommendations
from schemas.train import TrainRecommendations
from schemas.itinerary import DetailedItinerary
from schemas.final import FinalTravelPlan
from schemas.critic import ValidationResult


# ============================================================
# STATE
# ============================================================

class TravelState(TypedDict):

    # Complete conversation
    messages: Annotated[
        list[BaseMessage],
        add_messages,
    ]

    # Current active agent
    current_agent: str | None

    # Planner output
    planner_output: TripRequirements | None

    clarification_output: ClarificationResponse | None

    hotel_output: HotelRecommendations | None

    flight_output: FlightRecommendations | None

    train_output: TrainRecommendations | None

    itinerary_output: DetailedItinerary | None

    final_output: FinalTravelPlan | None

    critic_output: ValidationResult | None

    # Set by the hotel/flight/train nodes when a live-data tool fails. The API turns
    # these into a clarification message instead of silently returning bad data.
    hotel_error: str | None

    flight_error: str | None

    train_error: str | None

    # Human-readable notes when estimates replaced live data. Separate keys per
    # branch so the parallel hotel/flight/train nodes never write the same key.
    hotel_notice: str | None

    flight_notice: str | None

    train_notice: str | None

    # Set by the critic when the plan exceeds the budget (the plan is still
    # returned; the warning is shown to the user).
    budget_warning: str | None
