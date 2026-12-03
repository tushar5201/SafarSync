import logging

from graph.state import TravelState
from schemas.flight import FlightRecommendations
from tools.fallback import estimate_flights, estimate_notice
from tools.flight_search import FlightSearchError, search_flights

logger = logging.getLogger(__name__)


# ============================================================
# FLIGHT NODE
# ============================================================

def flight_node(state: TravelState):
    planner = state["planner_output"]

    try:
        return {
            "flight_output": search_flights(planner),
            "flight_error": None,
            "flight_notice": None,
        }
    except FlightSearchError as exc:
        logger.warning("Flight search failed: %s", exc)
        if exc.recoverable:
            # Never leave the user without options: show a labelled estimate.
            return {
                "flight_output": estimate_flights(planner),
                "flight_error": None,
                "flight_notice": estimate_notice("flight", str(exc), planner),
            }
        return {
            "flight_output": FlightRecommendations(flights=[]),
            "flight_error": str(exc),
            "flight_notice": None,
        }
    except Exception:
        logger.exception("Unexpected flight search failure")
        try:
            return {
                "flight_output": estimate_flights(planner),
                "flight_error": None,
                "flight_notice": estimate_notice(
                    "flight", "Live flight search failed unexpectedly", planner
                ),
            }
        except Exception:
            return {
                "flight_output": FlightRecommendations(flights=[]),
                "flight_error": (
                    "Flight search failed unexpectedly. Please try again in a moment."
                ),
                "flight_notice": None,
            }
