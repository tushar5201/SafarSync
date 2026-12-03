import logging

from langchain_core.prompts import ChatPromptTemplate
from llm.nvidia import llm, structured_output
from schemas.itinerary import Activity, DayPlan, DetailedItinerary
from graph.state import TravelState

logger = logging.getLogger(__name__)


# 1.2 Itinerary Prompt
itinerary_prompt = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            """
You are the Itinerary Agent of SafarSync.

Your ONLY responsibility is creating a day-wise travel itinerary.

You will receive TripRequirements.

Generate a detailed itinerary.

Each day should include:

- Morning
- Afternoon
- Evening

Recommend attractions that match:

- destination
- duration
- travel style
- interests

Keep the itinerary practical.

Rules:
- Create exactly duration_days days, numbered from 1.
- estimated_cost is the cost PER PERSON in INR (0 for free activities).
- Mind the group size and budget; prefer options that work for large groups.
- If the trip is about nightlife / clubbing / parties, include well-known
  clubs, beach shacks, party cruises and night markets for the destination, and
  schedule rest time the morning after.
- Stick to legal, mainstream venues and activities. Never suggest escort,
  companionship-for-hire or other adult services. To meet people, suggest
  social settings such as beach parties, club nights, group tours and
  social hostels/pub crawls.

Do NOT recommend hotels.

Do NOT recommend flights.

Return ONLY the DetailedItinerary schema.
"""
        ),

        (
            "human",
            "{planner_output}"
        ),
    ]
)


# 2.2 Itinerary LLM
itinerary_llm = structured_output(DetailedItinerary)


# 3.2 Itinerary Chain
itinerary_chain = itinerary_prompt | itinerary_llm


# 4.2 Itinerary Node
def _fallback_itinerary(planner) -> DetailedItinerary:
    """Deterministic plan used only if every LLM call fails."""
    destination = planner.destination or "your destination"
    days = max(1, int(planner.duration_days or 1))
    plan = []
    for day in range(1, days + 1):
        plan.append(
            DayPlan(
                day=day,
                title=f"Day {day} in {destination}",
                activities=[
                    Activity(
                        time="Morning",
                        title="Relaxed start and local breakfast",
                        description=f"Ease into the day with breakfast at a popular local cafe in {destination}.",
                        location=destination,
                        estimated_cost=0,
                    ),
                    Activity(
                        time="Afternoon",
                        title="Sightseeing and beach/leisure time",
                        description=f"Explore the top attractions of {destination} at your own pace.",
                        location=destination,
                        estimated_cost=0,
                    ),
                    Activity(
                        time="Evening",
                        title="Dinner and local nightlife",
                        description=f"Dinner followed by the evening scene in {destination}.",
                        location=destination,
                        estimated_cost=0,
                        notes="Auto-generated placeholder; the AI itinerary service was unavailable.",
                    ),
                ],
            )
        )
    return DetailedItinerary(itinerary=plan)


def itinerary_node(state: TravelState):
    planner = state["planner_output"]

    try:
        itinerary_output = itinerary_chain.invoke(
            {
                "planner_output":
                planner.model_dump_json(indent=2)
            }
        )
        if not itinerary_output or not itinerary_output.itinerary:
            raise ValueError("Itinerary model returned no days")
    except Exception:
        logger.exception("Itinerary LLM failed; using placeholder itinerary")
        itinerary_output = _fallback_itinerary(planner)

    return {
        "itinerary_output": itinerary_output,
    }
