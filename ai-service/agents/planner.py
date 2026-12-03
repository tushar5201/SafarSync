from langchain_core.prompts import ChatPromptTemplate
from langchain_core.messages import HumanMessage, AIMessage
from llm.nvidia import llm, structured_output
from datetime import date

from schemas.planner import TripRequirements
from graph.state import TravelState
from tools.date_utils import extract_day_first_dates


# ============================================================
# PLANNER PROMPT
# ============================================================

planner_prompt = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            """
You are the Planner Agent of SafarSync.

Your ONLY responsibility is understanding the user's travel requirements.

The input is the COMPLETE conversation between the user and the assistant.

Your task is to combine all information from the conversation
and extract the latest travel requirements.

The following 6 fields are REQUIRED for trip planning:
- departure (the city/airport the user is starting their journey from)
- destination
- duration_days
- budget
- travelers
- travel_style

Never guess or assume values. Only extract information explicitly mentioned.

Date rules:
- Today's date is {today}. Never output a date in the past.
- Dates are DAY-FIRST (Indian format). "01-02-2027" means 1 February 2027
  (NOT 2 January). Always output start_date and end_date as YYYY-MM-DD.
- duration_days is the number of days the user states (for example "5 days").
  If only dates are given, count the days inclusive.
- travelers is the TOTAL number of people in the group.
- travel_style is a short phrase for the trip vibe (for example
  "clubbing / nightlife party", "luxury", "budget", "family").
- Put the user's interests (for example nightlife, beaches, clubbing) in
  interests, and any other wishes in special_requests.

If ANY of the 6 required fields are not explicitly mentioned in the conversation:
1. Leave that field as null.
2. You MUST add the name of every unmentioned required field to the missing_fields list.

For example, if the user does not mention where they are departing from, you MUST include "departure" in missing_fields.

Possible missing fields values:
- departure
- destination
- duration_days
- budget
- travelers
- travel_style

Return ONLY the TripRequirements object.

Do NOT generate:

- hotels
- flights
- itinerary
- travel recommendations
"""
        ),
        (
            "human",
            "{conversation}"
        ),
    ]
)


# ============================================================
# LLMs
# ============================================================

planner_llm = structured_output(TripRequirements)


# ============================================================
# LCEL CHAINS
# ============================================================

planner_chain = planner_prompt | planner_llm


REQUIRED_FIELDS = (
    "departure",
    "destination",
    "duration_days",
    "budget",
    "travelers",
    "travel_style",
)

_PLACEHOLDER_VALUES = {
    "",
    "unknown",
    "n/a",
    "na",
    "none",
    "not specified",
    "not provided",
}


def _is_missing(value) -> bool:
    """Treat empty strings, placeholders, and non-positive numbers as missing."""
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip().lower() in _PLACEHOLDER_VALUES
    if isinstance(value, (int, float)):
        return value <= 0
    return False


# ============================================================
# PLANNER NODE
# ============================================================

def planner_node(state: TravelState):
    # Build the entire conversation
    conversation = ""

    for message in state["messages"]:
        if isinstance(message, HumanMessage):
            conversation += f"User: {message.content}\n"
        elif isinstance(message, AIMessage):
            conversation += f"Assistant: {message.content}\n"

    planner_output = planner_chain.invoke(
        {
            "conversation": conversation,
            "today": date.today().isoformat(),
        }
    )

    # Deterministic date safety net: the user's own DD-MM-YYYY dates always
    # win over whatever the LLM produced (it often swaps day and month).
    for message in reversed(state["messages"]):
        if isinstance(message, HumanMessage):
            typed_dates = extract_day_first_dates(str(message.content))
            if typed_dates:
                typed_dates = sorted(typed_dates)
                planner_output.start_date = typed_dates[0]
                if len(typed_dates) > 1:
                    planner_output.end_date = typed_dates[-1]
                break

    # Derive missing_fields deterministically from the actual values. This
    # prevents a model that forgets to populate missing_fields (or reports a
    # field as missing while also filling it) from sending an incomplete plan
    # into the hotel/flight search.
    planner_output.missing_fields = [
        field
        for field in REQUIRED_FIELDS
        if _is_missing(getattr(planner_output, field))
    ]

    return {
        "planner_output": planner_output,
        "current_agent": "planner"
    }
