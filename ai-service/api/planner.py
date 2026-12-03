import logging
import os
from typing import Any, Dict, Literal, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, Header, HTTPException
from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field

from graph.builder import safarsync

load_dotenv()

logger = logging.getLogger(__name__)

router = APIRouter()

AI_SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN")


# ============================================================
# REQUEST SCHEMA
# ============================================================

class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class PlannerRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000)
    history: list[HistoryMessage] = Field(default_factory=list, max_length=50)
    thread_id: str = Field(default="default", max_length=200)


class ClarificationOptionPayload(BaseModel):
    id: str
    label: str


class ClarificationQuestionPayload(BaseModel):
    field: str
    label: str
    options: list[ClarificationOptionPayload] = Field(default_factory=list)
    multi_select: bool = False
    allow_custom: bool = False


class ClarificationPayload(BaseModel):
    missing_fields: list[str]
    question: str
    questions: list[str] = Field(default_factory=list)
    structured_questions: list[ClarificationQuestionPayload] = Field(default_factory=list)


class PlanTripResponse(BaseModel):
    status: str
    thread_id: str
    clarification: Optional[ClarificationPayload] = None
    final_plan: Optional[Dict[str, Any]] = None


# ============================================================
# AUTH
# ============================================================

def require_service_token(
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
) -> None:
    """Protect the AI service when AI_SERVICE_TOKEN is configured.

    In local development the token can be omitted. In production both the
    backend and the AI service must share the same secret.
    """
    if AI_SERVICE_TOKEN and x_service_token != AI_SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid service token")


# ============================================================
# RUN GRAPH
# ============================================================

def _build_messages(prompt: str, history: list[HistoryMessage] | None):
    messages = []
    for item in history or []:
        if item.role == "user":
            messages.append(HumanMessage(content=item.content))
        else:
            messages.append(AIMessage(content=item.content))
    messages.append(HumanMessage(content=prompt))
    return messages


def run_graph(
    prompt: str,
    thread_id: str = "default",
    history: list[HistoryMessage] | None = None,
):
    """Run the planning graph for a single request.

    The graph is stateless; ``history`` supplies the earlier conversation so
    the planner can resolve follow-up answers such as "budget is ₹30,000".
    """
    result = safarsync.invoke(
        {"messages": _build_messages(prompt, history)}
    )
    return result


# ============================================================
# API
# ============================================================

@router.post(
    "/plan-trip",
    response_model=PlanTripResponse,
    dependencies=[Depends(require_service_token)],
)
def plan_trip(request: PlannerRequest):
    try:
        result = run_graph(
            request.prompt,
            request.thread_id,
            request.history,
        )
    except Exception:
        logger.exception("Planning graph failed for thread %s", request.thread_id)
        raise HTTPException(
            status_code=500,
            detail="The planning engine failed to process this request. Please try again.",
        )

    # A live-data tool failed. Ask the user for the missing information instead
    # of returning a plan with empty hotels/flights/trains.
    tool_errors = [
        error
        for error in (result.get("hotel_error"), result.get("flight_error"), result.get("train_error"))
        if error
    ]
    if tool_errors:
        return PlanTripResponse(
            status="clarification_needed",
            thread_id=request.thread_id,
            clarification=ClarificationPayload(
                missing_fields=[],
                question=" ".join(tool_errors),
            ),
            final_plan=None,
        )

    clarification_out = result.get("clarification_output")
    final_out = result.get("final_output")

    if clarification_out or not final_out:
        planner_output = result.get("planner_output")
        missing = planner_output.missing_fields if planner_output else []
        question = (
            clarification_out.message
            if clarification_out
            else (
                result["messages"][-1].content
                if result.get("messages")
                else "Please provide a few more details for your trip."
            )
        )

        structured_questions = []
        if clarification_out and clarification_out.structured_questions:
            for sq in clarification_out.structured_questions:
                structured_questions.append({
                    "field": sq.field,
                    "label": sq.label,
                    "options": [{"id": o.id, "label": o.label} for o in sq.options],
                    "multi_select": sq.multi_select,
                    "allow_custom": sq.allow_custom,
                })

        return PlanTripResponse(
            status="clarification_needed",
            thread_id=request.thread_id,
            clarification=ClarificationPayload(
                missing_fields=missing,
                question=question,
                structured_questions=structured_questions,
            ),
            final_plan=None,
        )

    return PlanTripResponse(
        status="completed",
        thread_id=request.thread_id,
        clarification=None,
        final_plan={
            "planner_output": (
                result["planner_output"].model_dump()
                if result.get("planner_output")
                else None
            ),
            "hotels": (
                result["hotel_output"].model_dump()
                if result.get("hotel_output")
                else None
            ),
            "flights": (
                result["flight_output"].model_dump()
                if result.get("flight_output")
                else None
            ),
            "trains": (
                result["train_output"].model_dump()
                if result.get("train_output")
                else None
            ),
            "itinerary": (
                result["itinerary_output"].model_dump()
                if result.get("itinerary_output")
                else None
            ),
            "final_output": final_out.model_dump() if final_out else None,
        },
    )
