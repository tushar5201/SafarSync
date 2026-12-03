from langchain_core.messages import AIMessage
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel
from schemas.planner import (
    ClarificationResponse,
    ClarificationQuestion,
    ClarificationOption,
    TripRequirements,
)
from graph.state import TravelState
from llm.nvidia import structured_output


# ============================================================
# STATIC FIELD CONFIG (FALLBACK)
# ============================================================

# Options per field. multi_select=True means checkboxes (multiple can be chosen).
# allow_custom=True adds an "Other" option that shows a text input for custom entry.
FIELD_CONFIG = {
    "departure": {
        "label": "Departing from",
        "options": [
            "Mumbai", "Delhi", "Bangalore", "Chennai", "Kolkata",
            "Hyderabad", "Pune", "Ahmedabad", "Surat",
            "Other",
        ],
        "multi_select": False,
        "allow_custom": True,
    },
    "destination": {
        "label": "Destination",
        "options": [
            "Goa", "Manali", "Kerala", "Rajasthan (Jaipur/Udaipur)",
            "Agra", "Varanasi", "Abu & Ambaji temples",
            "Other",
        ],
        "multi_select": False,
        "allow_custom": True,
    },
    "duration_days": {
        "label": "Trip duration",
        "options": ["1 day", "2 days", "3 days", "4 days", "5 days", "6-7 days", "8+ days"],
        "multi_select": False,
        "allow_custom": True,
    },
    "budget": {
        "label": "Approximate budget",
        "options": ["Under ₹10,000", "₹10,000–₹25,000", "₹25,000–₹50,000", "₹50,000–₹1,00,000", "Above ₹1,00,000"],
        "multi_select": False,
        "allow_custom": True,
    },
    "travelers": {
        "label": "Number of travelers",
        "options": ["1 person", "2 people", "3 people", "4 people", "5+ people"],
        "multi_select": False,
        "allow_custom": True,
    },
    "travel_style": {
        "label": "Trip style",
        "options": ["Budget", "Comfort / Family", "Luxury", "Adventure", "Honeymoon / Romantic"],
        "multi_select": False,
        "allow_custom": True,
    },
}


# ============================================================
# DYNAMIC OPTIONS LLM CHAIN
# ============================================================

# Pydantic model for structured output from the dynamic options LLM
class DynamicClarificationOptions(BaseModel):
    questions: list[dict]  # Each dict: field, label, options (list of {id, label}), multi_select


dynamic_options_prompt = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            """
You are an expert travel planner generating clarification options for a trip planning assistant.

Given the current trip context (some fields may be filled, others missing), generate relevant, context-aware options for EACH missing field.

CONTEXT FIELDS (may be null if not yet specified):
- departure: {departure}
- destination: {destination}
- duration_days: {duration_days}
- budget: {budget}
- travelers: {travelers}
- travel_style: {travel_style}

MISSING FIELDS TO GENERATE OPTIONS FOR: {missing_fields}

RULES:
1. Generate 4-6 options per missing field
2. Make options CONTEXT-AWARE and REALISTIC based on the filled fields
3. Use Indian Rupee format for budget (e.g., "₹5,000–₹10,000", "₹50,000–₹1,00,000")
4. Keep option labels CONCISE (max 30 characters)
5. Return ONLY valid JSON matching the schema

FIELD-SPECIFIC GUIDANCE:

**budget**: Generate ranges appropriate for the destination:
- Domestic budget destinations (Goa, Manali, Kerala, etc.): ₹5k-10k, ₹10k-15k, ₹15k-25k, ₹25k-40k, ₹40k+
- Domestic premium destinations (Andamans, Leh-Ladakh, Kashmir): ₹15k-25k, ₹25k-40k, ₹40k-60k, ₹60k-1L, ₹1L+
- International (Thailand, Bali, Dubai, Europe, etc.): ₹50k-1L, ₹1L-2L, ₹2L-3L, ₹3L-5L, ₹5L+

**destination**: Suggest popular destinations based on departure city:
- From Mumbai: Goa, Kerala, Rajasthan, Andamans, Maldives, Dubai, Thailand
- From Delhi: Manali, Kashmir, Rajasthan, Kerala, Thailand, Bali, Europe
- From Bangalore: Goa, Kerala, Coorg, Andamans, Maldives, Sri Lanka, Thailand
- From Chennai: Kerala, Andamans, Sri Lanka, Maldives, Thailand, Bali
- From Kolkata: Andamans, Bhutan, Thailand, Bali, Kerala, Kashmir

**duration_days**: Suggest appropriate durations based on destination type:
- Weekend getaways (nearby hills/beaches): 2 days, 3 days, 4 days, 5 days
- Standard domestic (Goa, Kerala, Rajasthan): 3 days, 4 days, 5 days, 6-7 days, 8+ days
- Extended domestic (Leh-Ladakh, Andamans, Kashmir): 5 days, 6-7 days, 8-10 days, 10+ days
- International short (Thailand, Dubai, Bali, Sri Lanka): 4 days, 5 days, 6-7 days, 8-10 days
- International long (Europe, USA, Australia): 7 days, 10-12 days, 14 days, 14+ days

**travel_style**: Suggest relevant styles based on destination and budget:
- Beach destinations (Goa, Kerala, Andamans, Maldives, Bali, Thailand): Budget, Comfort/Family, Luxury, Honeymoon/Romantic, Adventure
- Hill stations (Manali, Kashmir, Leh-Ladakh, Coorg): Budget, Comfort/Family, Luxury, Adventure, Honeymoon/Romantic
- Cultural/heritage (Rajasthan, Varanasi, Agra, Hampi): Budget, Comfort/Family, Luxury, Heritage/Cultural
- International: Budget, Comfort/Family, Luxury, Adventure, Honeymoon/Romantic

**departure**: Suggest major cities near user or popular departure points for the destination:
- For domestic: Major metros (Mumbai, Delhi, Bangalore, Chennai, Kolkata, Hyderabad, Pune, Ahmedabad)
- For international: Major international airports (Mumbai, Delhi, Bangalore, Chennai, Hyderabad, Kochi)

**travelers**: Keep simple options: "1 person", "2 people", "3-4 people", "5+ people"

Return JSON in this exact format:
{{
  "questions": [
    {{
      "field": "budget",
      "label": "Approximate budget",
      "options": [
        {{"id": "₹10,000–₹25,000", "label": "₹10,000–₹25,000"}},
        {{"id": "₹25,000–₹50,000", "label": "₹25,000–₹50,000"}},
        {{"id": "₹50,000–₹1,00,000", "label": "₹50,000–₹1,00,000"}},
        {{"id": "Above ₹1,00,000", "label": "Above ₹1,00,000"}}
      ],
      "multi_select": false
    }}
  ]
}}
"""
        ),
        (
            "human",
            "Generate dynamic clarification options for the missing fields."
        ),
    ]
)


# Create the structured output LLM for dynamic options
dynamic_options_llm = structured_output(DynamicClarificationOptions)

# LCEL chain for dynamic options
dynamic_options_chain = dynamic_options_prompt | dynamic_options_llm


# ============================================================
# CLARIFICATION NODE
# ============================================================

# Fields that should show an "Other" text input option.
ALLOW_CUSTOM_FIELDS = {
    "departure",
    "destination",
    "duration_days",
    "budget",
    "travelers",
    "travel_style",
}


def _build_questions_from_config(missing_fields: list[str]) -> list[ClarificationQuestion]:
    """Build clarification questions using static FIELD_CONFIG (fallback)."""
    structured_questions = []
    for field in missing_fields:
        cfg = FIELD_CONFIG.get(field)
        if cfg:
            structured_questions.append(
                ClarificationQuestion(
                    field=field,
                    label=cfg["label"],
                    options=[ClarificationOption(id=o, label=o) for o in cfg["options"]],
                    multi_select=cfg["multi_select"],
                    allow_custom=cfg.get("allow_custom", False),
                )
            )
        else:
            structured_questions.append(
                ClarificationQuestion(
                    field=field,
                    label=field.replace("_", " ").title(),
                    allow_custom=field in ALLOW_CUSTOM_FIELDS,
                )
            )
    return structured_questions


def _extract_labels(options: list) -> list[str]:
    """Extract label strings from a list of option dicts or plain strings."""
    labels = []
    for opt in options:
        if isinstance(opt, dict):
            label = opt.get("label", opt.get("id", ""))
        else:
            label = str(opt)
        label = label.strip()
        if label:
            labels.append(label)
    return labels


def _merge_options(field: str, dynamic_opts: list, static_cfg: dict) -> list:
    """Merge dynamic options with static fallback, ensuring 'Other' is present when allowed."""
    seen = set()
    merged = []

    # Process dynamic options first
    for label in _extract_labels(dynamic_opts):
        if label not in seen:
            seen.add(label)
            merged.append(label)

    # Add static options not already covered
    for opt in static_cfg.get("options", []):
        if opt not in seen:
            seen.add(opt)
            merged.append(opt)

    # Ensure "Other" option exists for fields that allow custom input
    if static_cfg.get("allow_custom") and "Other" not in seen:
        merged.append("Other")

    # Cap at 6 options but always keep "Other" if it was added
    if len(merged) > 6 and "Other" in merged:
        # Keep first 5 + "Other"
        other_idx = merged.index("Other")
        merged = merged[:5] + ["Other"]
    elif len(merged) > 6:
        merged = merged[:6]

    return merged


def _build_questions_from_dynamic(options: DynamicClarificationOptions) -> list[ClarificationQuestion]:
    """Build clarification questions from dynamic LLM output."""
    structured_questions = []
    for q in options.questions:
        field = q["field"]
        static_cfg = FIELD_CONFIG.get(field, {})
        merged_opts = _merge_options(field, q.get("options", []), static_cfg)
        structured_questions.append(
            ClarificationQuestion(
                field=field,
                label=q["label"],
                options=[ClarificationOption(id=o, label=o) for o in merged_opts],
                multi_select=q.get("multi_select", False),
                allow_custom=field in ALLOW_CUSTOM_FIELDS,
            )
        )
    return structured_questions


def clarification_node(state: TravelState):
    planner = state["planner_output"]
    missing_fields = planner.missing_fields

    # Try to generate dynamic options using LLM
    structured_questions = []
    try:
        # Prepare context for the dynamic options chain
        context = {
            "departure": planner.departure or "Not specified",
            "destination": planner.destination or "Not specified",
            "duration_days": str(planner.duration_days) if planner.duration_days else "Not specified",
            "budget": f"₹{planner.budget:,}" if planner.budget else "Not specified",
            "travelers": str(planner.travelers) if planner.travelers else "Not specified",
            "travel_style": planner.travel_style or "Not specified",
            "missing_fields": ", ".join(missing_fields),
        }

        dynamic_result = dynamic_options_chain.invoke(context)
        structured_questions = _build_questions_from_dynamic(dynamic_result)
    except Exception as e:
        # Fallback to static config if LLM fails
        print(f"Dynamic options generation failed, using static fallback: {e}")
        structured_questions = _build_questions_from_config(missing_fields)

    message = (
        "Before I continue planning your trip, "
        "please select your answers below:\n\n"
    )
    for sq in structured_questions:
        message += f"{sq.label}:\n"

    clarification = ClarificationResponse(
        questions=[sq.label for sq in structured_questions],
        structured_questions=structured_questions,
        message=message,
    )

    return {
        "clarification_output": clarification,
        "messages": [
            AIMessage(content=message)
        ],
        "current_agent": "clarification",
    }