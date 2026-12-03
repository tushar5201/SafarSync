import logging

from langchain_core.messages import AIMessage

from graph.state import TravelState
from schemas.critic import ValidationResult
from schemas.planner import ClarificationResponse
from tools.trip_math import nights_of, rooms_for, travellers_of

logger = logging.getLogger(__name__)

# ============================================================
# CRITIC
# ============================================================
# Fully deterministic: the budget check never depends on an LLM call. When the
# plan is over budget it is STILL returned, together with a clear warning and
# ways to cut cost, instead of blocking the user with a dead end.
# Now considers BOTH flight AND train — picks the cheaper transport option.


def _money(value: float) -> str:
    return f"{value:,.0f}"


def critic_node(state: TravelState):
    planner = state.get("planner_output")
    hotels = state.get("hotel_output")
    flights = state.get("flight_output")
    trains = state.get("train_output")
    itinerary = state.get("itinerary_output")

    if not planner or not planner.budget:
        return {
            "critic_output": ValidationResult(
                is_valid=True,
                critique="No budget was provided, so budget validation was skipped.",
            ),
            "current_agent": "critic",
        }

    # A real (non-recoverable) tool error is reported by the API layer.
    if state.get("hotel_error") or state.get("flight_error") or state.get("train_error"):
        return {
            "critic_output": ValidationResult(
                is_valid=True,
                critique="Pricing was unavailable, so budget validation was skipped.",
            ),
            "current_agent": "critic",
        }

    if not hotels or not hotels.hotels:
        critique = (
            "I couldn't find any hotels for these dates. Would you like to "
            "change your travel dates or destination?"
        )
        return {
            "critic_output": ValidationResult(is_valid=False, critique=critique),
            "clarification_output": ClarificationResponse(
                questions=["No hotels found"], message=critique
            ),
            "messages": [AIMessage(content=critique)],
            "current_agent": "critic",
        }

    # Need at least ONE transport option (flight OR train)
    has_flights = flights and flights.flights
    has_trains = trains and trains.trains

    if not has_flights and not has_trains:
        critique = (
            "I couldn't find any flights or trains for that route and those dates. "
            "Could you check the departure city and travel dates, or try a "
            "nearby city?"
        )
        return {
            "critic_output": ValidationResult(is_valid=False, critique=critique),
            "clarification_output": ClarificationResponse(
                questions=["No transport found"], message=critique
            ),
            "messages": [AIMessage(content=critique)],
            "current_agent": "critic",
        }

    nights = nights_of(planner)
    travellers = travellers_of(planner)
    rooms = rooms_for(travellers)

    cheapest_hotel = min(h.price_per_night for h in hotels.hotels)
    hotel_total = cheapest_hotel * nights * rooms

    # Choose cheaper transport: flight vs train (per traveller)
    cheapest_flight = min(f.price for f in flights.flights) if has_flights else None
    cheapest_train = min(t.price for t in trains.trains) if has_trains else None

    if cheapest_flight is not None and cheapest_train is not None:
        transport_per_traveller = min(cheapest_flight, cheapest_train)
        transport_mode = "train" if cheapest_train <= cheapest_flight else "flight"
    elif cheapest_train is not None:
        transport_per_traveller = cheapest_train
        transport_mode = "train"
    else:
        transport_per_traveller = cheapest_flight
        transport_mode = "flight"

    transport_total = transport_per_traveller * travellers

    # Activity costs are PER PERSON, so scale them by the group size.
    itinerary_total = 0.0
    if itinerary:
        itinerary_total = travellers * sum(
            float(activity.estimated_cost or 0)
            for day in itinerary.itinerary
            for activity in day.activities
        )

    total_cost = hotel_total + transport_total + itinerary_total
    budget = float(planner.budget)
    is_valid = total_cost <= budget * 1.05  # 5% grace for local taxes/fees

    if is_valid:
        transport_label = f"{transport_mode}s"
        return {
            "critic_output": ValidationResult(
                is_valid=True,
                critique=(
                    f"Estimated cost ₹{_money(total_cost)} fits within your "
                    f"₹{_money(budget)} budget (using {transport_label})."
                ),
            ),
            "budget_warning": None,
            "current_agent": "critic",
        }

    warning = (
        f"Budget check: the cheapest combination costs about ₹{_money(total_cost)} "
        f"(hotels ₹{_money(hotel_total)} for {nights} night(s) in {rooms} room(s), "
        f"{transport_mode}s ₹{_money(transport_total)} for {travellers} traveller(s), "
        f"activities ₹{_money(itinerary_total)}), which is ₹{_money(total_cost - budget)} "
        f"above your ₹{_money(budget)} budget. To bring it down: choose {transport_mode}s, "
        f"share more people per room, shorten the stay, or raise the budget."
    )

    return {
        "critic_output": ValidationResult(is_valid=False, critique=warning),
        "budget_warning": warning,
        "current_agent": "critic",
    }
