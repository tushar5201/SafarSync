from api.planner import HistoryMessage, run_graph
from utils.display import (
    display_trip_requirements,
    display_clarification,
    display_hotel_recommendations,
    display_flight_recommendations,
    display_itinerary,
    display_final_travel_plan,
)


# ============================================================
# MAIN (local CLI)
# ============================================================

if __name__ == "__main__":

    print("\n========================================")
    print("        Welcome to SafarSync")
    print("========================================\n")

    thread_id = "local-cli"
    history: list[HistoryMessage] = []

    while True:

        user_input = input("You : ")

        if user_input.lower() == "exit":
            break

        if not user_input.strip():
            continue

        result = run_graph(user_input, thread_id, history)

        planner = result.get("planner_output")
        if planner:
            display_trip_requirements(planner)

        history.append(HistoryMessage(role="user", content=user_input))

        if result.get("hotel_error") or result.get("flight_error"):
            message = result.get("hotel_error") or result.get("flight_error")
            print(f"\nAgent: {message}\n")
            history.append(HistoryMessage(role="assistant", content=message))
            continue

        if result.get("clarification_output"):
            message = result["clarification_output"].message
            display_clarification(message)
            history.append(HistoryMessage(role="assistant", content=message))
            continue

        if result.get("hotel_output"):
            display_hotel_recommendations(result["hotel_output"].hotels)

        if result.get("flight_output"):
            display_flight_recommendations(result["flight_output"].flights)

        if result.get("itinerary_output"):
            display_itinerary(result["itinerary_output"].itinerary)

        if result.get("final_output"):
            display_final_travel_plan(result["final_output"])
            history.append(
                HistoryMessage(
                    role="assistant",
                    content=result["final_output"].summary,
                )
            )
