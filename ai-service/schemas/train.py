from pydantic import BaseModel, Field
from typing import Optional


class TrainRecommendation(BaseModel):
    """Single train option for a specific class."""

    name: str = Field(description="Train name (e.g., 'Rajdhani Express', 'Estimated SL')")
    train_number: str = Field(default="EST", description="Train number or 'EST' for estimates")
    departure_station: str = Field(description="Departure station name/code")
    arrival_station: str = Field(description="Arrival station name/code")
    departure_time: str = Field(description="Departure time (HH:MM) or 'N/A' for estimates")
    arrival_time: str = Field(description="Arrival time (HH:MM) or 'N/A' for estimates")
    duration: str = Field(description="Journey duration (e.g., '16h 30m')")
    travel_class: str = Field(description="Class: SL, 3AC, 2AC, 1AC, CC, EC")
    price: float = Field(description="Per traveller fare in INR")
    price_total: float = Field(description="Total fare for all travellers in INR")
    currency: str = Field(default="INR")
    is_estimate: bool = Field(default=True, description="True if fare is estimated, not live")
    booking_url: str = Field(description="IRCTC booking/search URL")
    # New fields for real train data
    train_type: Optional[str] = Field(default=None, description="Type: Rajdhani, Shatabdi, Express, etc.")
    intermediate_stations: Optional[list[str]] = Field(default=None, description="List of intermediate stations")
    route_description: Optional[str] = Field(default=None, description="Human-readable route with intermediate stations")


class TrainRecommendations(BaseModel):
    """Container for multiple train recommendations."""

    trains: list[TrainRecommendation] = Field(default_factory=list)