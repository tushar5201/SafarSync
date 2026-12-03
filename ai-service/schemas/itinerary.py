from pydantic import BaseModel


class Activity(BaseModel):

    time: str

    title: str

    description: str

    location: str

    # Cost PER PERSON in INR (0 for free activities).
    estimated_cost: float = 0

    notes: str | None = None


class DayPlan(BaseModel):

    day: int

    title: str

    activities: list[Activity]


class DetailedItinerary(BaseModel):

    itinerary: list[DayPlan]
