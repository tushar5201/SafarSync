import logging

from graph.state import TravelState
from schemas.train import TrainRecommendations
from tools.fallback import estimate_trains, estimate_notice
from tools.train_search import TrainSearchError, search_trains

logger = logging.getLogger(__name__)


# ============================================================
# TRAIN NODE
# ============================================================

def train_node(state: TravelState):
    planner = state["planner_output"]

    try:
        return {
            "train_output": search_trains(planner),
            "train_error": None,
            "train_notice": None,
        }
    except TrainSearchError as exc:
        logger.warning("Train search failed: %s", exc)
        if exc.recoverable:
            return {
                "train_output": estimate_trains(planner),
                "train_error": None,
                "train_notice": estimate_notice("train", str(exc), planner),
            }
        return {
            "train_output": TrainRecommendations(trains=[]),
            "train_error": str(exc),
            "train_notice": None,
        }
    except Exception:
        logger.exception("Unexpected train search failure")
        try:
            return {
                "train_output": estimate_trains(planner),
                "train_error": None,
                "train_notice": estimate_notice(
                    "train", "Live train search failed unexpectedly", planner
                ),
            }
        except Exception:
            return {
                "train_output": TrainRecommendations(trains=[]),
                "train_error": (
                    "Train search failed unexpectedly. Please try again in a moment."
                ),
                "train_notice": None,
            }