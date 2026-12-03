"""Offline tests: fake LLM + mocked SerpAPI. Run: pytest -q"""
import os, sys, types
from datetime import date
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
os.environ["NVIDIA_API_KEY"] = "test"
os.environ["SERPAPI_KEY"] = "test-key\r"   # trailing CR must be tolerated

import pytest
from langchain_core.runnables import RunnableLambda

from schemas.planner import TripRequirements
from schemas.itinerary import DetailedItinerary, DayPlan, Activity
from schemas.final import ComposerNarrative
from tools import serpapi_client
from tools.date_utils import calculate_trip_dates, extract_day_first_dates

TRIP = TripRequirements(
    departure="Surat", destination="Goa", duration_days=5, budget=150000,
    travelers=13, travel_style="clubbing party", interests=["nightlife"],
    start_date="2027-02-01", end_date="2027-02-06",
)


class Resp:
    def __init__(self, status, payload): self.status_code, self._p = status, payload
    def json(self): return self._p


FLIGHTS = {"best_flights": [{"flights": [{"airline": "IndiGo", "flight_number": "6E 1",
            "departure_airport": {"name": "Surat", "time": "2027-02-01 08:00"},
            "arrival_airport": {"name": "Goa", "time": "2027-02-01 09:30"}}],
            "total_duration": 90, "price": 6400}]}
HOTELS = {"properties": [{"name": "Beach Resort", "overall_rating": 4.2,
          "rate_per_night": {"extracted_lowest": 2400, "lowest": "₹2,400"},
          "nearby_places": [{"name": "Baga"}], "link": "http://x"}]}


@pytest.fixture(autouse=True)
def clear_cache():
    serpapi_client._cache.clear()


def fake_get(calls):
    def _get(url, params=None, timeout=None):
        calls.append(dict(params))
        return Resp(200, FLIGHTS if params["engine"] == "google_flights" else HOTELS)
    return _get


def test_dates_day_first_and_past_roll():
    assert extract_day_first_dates("from 01-02-2027 to 06-02-2027") == ["2027-02-01", "2027-02-06"]
    assert calculate_trip_dates("01-02-2027", "06-02-2027", 5) == ("2027-02-01", "2027-02-06")
    ci, co = calculate_trip_dates("2024-02-01", "2024-02-06", 5, today=date(2026, 11, 29))
    assert (ci, co) == ("2027-02-01", "2027-02-06")


def test_search_params_for_large_group():
    from tools.flight_search import search_flights
    from tools.hotel_search import search_hotels
    calls = []
    with mock.patch("requests.get", fake_get(calls)):
        f = search_flights(TRIP); h = search_hotels(TRIP)
    fl = next(c for c in calls if c["engine"] == "google_flights")
    ho = next(c for c in calls if c["engine"] == "google_hotels")
    assert fl["adults"] == 1 and fl["api_key"] == "test-key"     # no 9-pax limit, key cleaned
    assert ho["adults"] == 2                                       # per-room occupancy
    assert f.flights[0].price == 6400 and f.flights[0].price_total == 6400 * 13
    assert h.hotels[0].price_per_night == 2400 and not h.hotels[0].is_estimate


@pytest.mark.parametrize("status,payload", [(401, {"error": "Invalid API key"}),
                                            (429, {"error": "Your account has run out of searches."}),
                                            (400, {"error": "bad date"}), (503, None)])
def test_provider_failure_gives_estimates_not_errors(status, payload):
    from agents.hotel import hotel_node
    from agents.flight import flight_node
    state = {"planner_output": TRIP}
    with mock.patch("requests.get", lambda *a, **k: Resp(status, payload)), mock.patch("time.sleep"):
        h = hotel_node(state); f = flight_node(state)
    assert h["hotel_error"] is None and f["flight_error"] is None
    assert h["hotel_output"].hotels and all(x.is_estimate for x in h["hotel_output"].hotels)
    assert f["flight_output"].flights[0].is_estimate
    assert "booking.com" in h["hotel_notice"] and "google.com/travel/flights" in f["flight_notice"]


def test_network_error_retries_then_estimates():
    import requests
    from agents.flight import flight_node
    n = {"c": 0}
    def boom(*a, **k): n["c"] += 1; raise requests.ConnectionError("dns")
    with mock.patch("requests.get", boom), mock.patch("time.sleep"):
        out = flight_node({"planner_output": TRIP})
    assert n["c"] == 3 and out["flight_output"].flights[0].is_estimate


def test_unknown_airport_still_asks_user():
    from agents.flight import flight_node
    t = TRIP.model_copy(update={"departure": "Atlantis"})
    out = flight_node({"planner_output": t})
    assert out["flight_error"] and "airport" in out["flight_error"]


def test_full_graph_over_budget_still_returns_plan():
    import llm.nvidia as nv
    day = DayPlan(day=1, title="d", activities=[Activity(time="Evening", title="Club", description="x",
                  location="Baga", estimated_cost=1500)])
    fakes = {
        "TripRequirements": lambda _: TRIP.model_copy(update={"start_date": "2027-02-02", "end_date": "2027-02-06"}),
        "DetailedItinerary": lambda _: DetailedItinerary(itinerary=[day]),
        "ComposerNarrative": lambda _: ComposerNarrative(summary="Fun trip", important_tips=["Carry ID"]),
    }
    with mock.patch.object(nv, "structured_output", lambda schema: RunnableLambda(fakes[schema.__name__])):
        for m in [m for m in list(sys.modules) if m.startswith(("agents.", "graph.", "api."))]:
            del sys.modules[m]
        from api.planner import run_graph
        with mock.patch("requests.get", fake_get([])):
            res = run_graph("plan goa trip from surat 01-02-2027 to 06-02-2027 13 people")
    plan = res["final_output"]
    assert res["planner_output"].start_date == "2027-02-01"     # user's date beat the LLM's swap
    assert plan.hotels and plan.flights and plan.nights == 5
    assert any("Budget check" in t for t in plan.important_tips)  # warning, not a dead end
