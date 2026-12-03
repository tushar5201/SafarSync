# SafarSync – bug-fix notes

## "Hotel/Flight search is temporarily unavailable" – causes fixed
1. **Group size broke the searches.** Google Flights allows max 9 passengers; 13 was sent as `adults=13`.
   Now flights are searched for 1 adult (per-person fare) and multiplied by group size; hotels are searched
   per room (2 guests) because the budget maths already assumes 2 per room.
2. **Every SerpAPI failure looked identical.** New `tools/serpapi_client.py` classifies the failure
   (bad key / quota / bad params / no results / outage), retries transient errors 3x, caches identical
   searches for 6h (saves free quota) and logs the real reason (`docker compose logs ai-service`).
3. **Dates.** `01-02-2027` is now always read day-first (1 Feb). User-typed DD-MM-YYYY dates override the
   LLM's output; the planner is told today's date; past dates are rolled forward (providers reject them).
4. **Keys with hidden `\r`/spaces/quotes** (Windows `.env`) are cleaned (`tools/config.py`).

## "Working at any cost" safety nets (free)
- If live data is unavailable, hotels/flights fall back to **clearly labelled estimates** (`is_estimate`) with
  a Booking.com / Google Flights link; the UI shows "(est.)".
- Over-budget plans are **no longer blocked** – the plan is returned with a budget warning + ways to cut cost.
- Critic is deterministic (no LLM call). Activity costs are per person × group size.
- Hotel budget filter relaxes to the cheapest real hotels instead of returning nothing.
- No flights from small airports (e.g. Surat) -> nearby airports (Mumbai/Ahmedabad/Vadodara) are tried.
- Itinerary LLM failure -> placeholder itinerary instead of HTTP 500.
- Optional free **Gemini fallback LLM** (set `GOOGLE_API_KEY`) if NVIDIA fails; LLM timeout/retries added.
- LangGraph critic now uses a true join `add_edge([hotel, flight, itinerary], critic)`.
- Frontend uses the backend's `nights` (dates-based) for the cost card.
- Itinerary prompt keeps suggestions to legal mainstream venues (clubs, beach parties, cruises, group events).

## Tests
`cd ai-service && pip install pytest && pytest -q`  (offline: fake LLM + mocked SerpAPI)
