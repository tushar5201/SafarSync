import logging

from langchain_core.prompts import ChatPromptTemplate

from graph.state import TravelState
from llm.nvidia import llm, structured_output
from schemas.final import ComposerNarrative, FinalTravelPlan
from schemas.train import TrainRecommendation
from tools.trip_math import nights_of

logger = logging.getLogger(__name__)


# ============================================================
# COMPOSER PROMPT
# ============================================================
# The LLM only writes the summary and travel tips. Hotels, flights, trains and the
# itinerary are copied verbatim from the specialist agents below.

composer_prompt = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            """
You are the Response Composer Agent of SafarSync.

Write a short trip summary (2-4 sentences) and 3-5 practical travel tips for
the traveller. Use the planner output and the specialist results provided.

Rules:
- Do NOT invent hotels, flights, trains, prices, ratings, or activities.
- Do NOT repeat exact prices; the UI shows those separately.
- Keep the summary warm and specific to the destination and travel style.
- Return ONLY the ComposerNarrative schema.
""",
        ),
        (
            "human",
            """
Planner output:
{planner_output}

Hotel recommendations:
{hotel_output}

Flight recommendations:
{flight_output}

Train recommendations:
{train_output}

Itinerary:
{itinerary_output}
""",
        ),
    ]
)

composer_llm = structured_output(ComposerNarrative)
composer_chain = composer_prompt | composer_llm


def _fallback_narrative(planner, hotels, flights, trains, itinerary_days):
    destination = (planner.destination if planner else None) or "your destination"
    days = (
        (planner.duration_days if planner else None)
        or len(itinerary_days)
        or 1
    )
    style = (planner.travel_style if planner else None) or "comfortable"

    transport_count = len(flights) + len(trains)
    transport_label = "transport option(s)" if transport_count else "flight option(s)"

    summary = (
        f"Here is a {days}-day {style} trip to {destination}, combining "
        f"{len(hotels)} hotel option(s), {transport_count} {transport_label}, and a "
        f"day-by-day itinerary built around the best local experiences."
    )

    tips = [
        "Book transport and hotels early to lock in the best available prices.",
        "Keep a government-issued photo ID with you while travelling.",
        "Check the local weather forecast a day before departure and pack accordingly.",
    ]

    if planner and planner.special_requests:
        tips.extend(str(request) for request in planner.special_requests[:2])

    return summary, tips[:5]


def response_composer_node(state: TravelState):
    planner = state.get("planner_output")
    hotels = state.get("hotel_output")
    flights = state.get("flight_output")
    trains = state.get("train_output")
    itinerary = state.get("itinerary_output")

    hotel_list = hotels.hotels if hotels else []
    flight_list = flights.flights if flights else []
    train_list = trains.trains if trains else []
    itinerary_days = itinerary.itinerary if itinerary else []

    try:
        narrative = composer_chain.invoke(
            {
                "planner_output": (
                    planner.model_dump_json(indent=2) if planner else "{}"
                ),
                "hotel_output": (
                    hotels.model_dump_json(indent=2) if hotels else "{}"
                ),
                "flight_output": (
                    flights.model_dump_json(indent=2) if flights else "{}"
                ),
                "train_output": (
                    trains.model_dump_json(indent=2) if trains else "{}"
                ),
                "itinerary_output": (
                    itinerary.model_dump_json(indent=2) if itinerary else "{}"
                ),
            }
        )
        summary = narrative.summary.strip()
        important_tips = [tip.strip() for tip in narrative.important_tips if tip.strip()]
        if not summary:
            raise ValueError("Composer returned an empty summary")
    except Exception:
        logger.exception("Composer LLM failed; using deterministic narrative")
        summary, important_tips = _fallback_narrative(
            planner, hotel_list, flight_list, train_list, itinerary_days
        )

    # Deterministic notes go first so they are never lost: estimate notices
    # and the budget warning.
    notes = [
        note
        for note in (
            state.get("budget_warning"),
            state.get("flight_notice"),
            state.get("hotel_notice"),
            state.get("train_notice"),
        )
        if note
    ]
    important_tips = notes + important_tips

    try:
        nights = nights_of(planner) if planner else None
    except Exception:
        nights = None

    final_output = FinalTravelPlan(
        summary=summary,
        destination=(
            (planner.destination if planner else None) or "Unknown"
        ),
        duration_days=int(
            (planner.duration_days if planner else None)
            or len(itinerary_days)
            or 1
        ),
        budget=int((planner.budget if planner else None) or 0),
        travelers=int((planner.travelers if planner else None) or 1),
        travel_style=(
            (planner.travel_style if planner else None) or "Standard"
        ),
        nights=nights,
        hotels=hotel_list,
        flights=flight_list,
        trains=train_list,
        itinerary=itinerary_days,
        important_tips=important_tips,
    )

    return {
        "final_output": final_output,
        "current_agent": "composer",
    }
