from pydantic import BaseModel, Field


class UserPreferences(BaseModel):

    food_preferences: list[str] = Field(default_factory=list)

    accommodation_type: str | None = None

    transport_preference: str | None = None

    accessibility_needs: list[str] = Field(default_factory=list)


class ClarificationOption(BaseModel):
    id: str
    label: str


class ClarificationQuestion(BaseModel):
    field: str
    label: str
    options: list[ClarificationOption] = Field(default_factory=list)
    multi_select: bool = False  # checkboxes when True, radio buttons when False
    allow_custom: bool = False  # show text input when "Other" is selected


class ClarificationResponse(BaseModel):

    questions: list[str] = Field(default_factory=list)
    structured_questions: list[ClarificationQuestion] = Field(default_factory=list)

    message: str


class TripRequirements(BaseModel):

    departure: str | None = None
    destination: str | None = None
    duration_days: int | None = None

    budget: int | None = None
    travelers: int | None = None

    travel_style: str | None = None

    interests: list[str] = Field(default_factory=list)

    preferences: UserPreferences = Field(
        default_factory=UserPreferences
    )

    start_date: str | None = None
    end_date: str | None = None          # NEW

    special_requests: list[str] = Field(default_factory=list)

    missing_fields: list[str] = Field(default_factory=list)