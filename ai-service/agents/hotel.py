import logging

from graph.state import TravelState
from schemas.hotel import HotelRecommendations
from tools.fallback import estimate_hotels, estimate_notice
from tools.hotel_search import HotelSearchError, search_hotels

logger = logging.getLogger(__name__)


# ============================================================
# HOTEL NODE
# ============================================================

def hotel_node(state: TravelState):
    planner = state["planner_output"]

    try:
        return {
            "hotel_output": search_hotels(planner),
            "hotel_error": None,
            "hotel_notice": None,
        }
    except HotelSearchError as exc:
        logger.warning("Hotel search failed: %s", exc)
        if exc.recoverable:
            # Never leave the user without options: show labelled estimates.
            return {
                "hotel_output": estimate_hotels(planner),
                "hotel_error": None,
                "hotel_notice": estimate_notice("hotel", str(exc), planner),
            }
        return {
            "hotel_output": HotelRecommendations(hotels=[]),
            "hotel_error": str(exc),
            "hotel_notice": None,
        }
    except Exception:
        logger.exception("Unexpected hotel search failure")
        try:
            return {
                "hotel_output": estimate_hotels(planner),
                "hotel_error": None,
                "hotel_notice": estimate_notice(
                    "hotel", "Live hotel search failed unexpectedly", planner
                ),
            }
        except Exception:
            return {
                "hotel_output": HotelRecommendations(hotels=[]),
                "hotel_error": (
                    "Hotel search failed unexpectedly. Please try again in a moment."
                ),
                "hotel_notice": None,
            }
