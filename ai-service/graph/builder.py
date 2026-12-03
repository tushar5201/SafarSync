from langgraph.graph import (
    StateGraph,
    START,
    END,
)

from graph.state import TravelState

from agents.supervisor import supervisor_node
from agents.planning import planning_node
from agents.planner import planner_node
from agents.router import (
    router_node,
    route_after_router,
)
from agents.critic import critic_node
from agents.clarification import clarification_node
from agents.hotel import hotel_node
from agents.flight import flight_node
from agents.train import train_node
from agents.itinerary import itinerary_node
from agents.composer import response_composer_node


# ============================================================
# GRAPH
# ============================================================

graph = StateGraph(TravelState)

# ============================================================
# NODES
# ============================================================

graph.add_node("supervisor", supervisor_node)
graph.add_node("planner", planner_node)
graph.add_node("router", router_node)
graph.add_node("clarification", clarification_node)
graph.add_node("planning", planning_node)
graph.add_node("hotel", hotel_node)
graph.add_node("flight", flight_node)
graph.add_node("train", train_node)
graph.add_node("itinerary", itinerary_node)
graph.add_node("composer", response_composer_node)
graph.add_node("critic", critic_node)

# ============================================================
# EDGES
# ============================================================

graph.add_edge(START, "supervisor")
graph.add_edge("supervisor", "planner")
graph.add_edge("planner", "router")

graph.add_conditional_edges(
    "router",
    route_after_router,
    {
        "clarification": "clarification",
        "planning": "planning",
    },
)

graph.add_edge("clarification", END)

# ---------------- 4-Way Parallel Planning Pipeline ----------------

# Fan-out: the Planning Coordinator dispatches Hotel, Flight, Train, and Itinerary
# agents simultaneously.
graph.add_edge("planning", "hotel")
graph.add_edge("planning", "flight")
graph.add_edge("planning", "train")
graph.add_edge("planning", "itinerary")

# Fan-in: the Critic waits until all 4 parallel branches complete.
# A list of sources makes the critic wait for ALL four branches (a true join).
graph.add_edge(["hotel", "flight", "train", "itinerary"], "critic")


def route_after_critic(state: TravelState):
    # A non-recoverable tool error: stop and let the API ask the user for a fix.
    if state.get("hotel_error") or state.get("flight_error") or state.get("train_error"):
        return END

    # Nothing at all to show (no hotels / no flights / no trains): ask the user instead.
    # An over-budget plan is NOT blocked; the composer attaches a warning.
    if state.get("clarification_output"):
        return END

    return "composer"


graph.add_conditional_edges(
    "critic",
    route_after_critic,
    {
        "composer": "composer",
        END: END,
    },
)

graph.add_edge("composer", END)

# ============================================================
# COMPILE
# ============================================================
# The graph is intentionally stateless: the backend sends the full user
# history with every request. This avoids in-memory checkpoints, unbounded
# memory growth, and cross-user thread collisions.

safarsync = graph.compile()
