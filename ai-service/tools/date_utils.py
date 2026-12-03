import re
from datetime import date, datetime, timedelta


# ============================================================
# Date helpers
# ============================================================
#
# Dates are DAY-FIRST (Indian convention): "01-02-2027" is 1 February 2027.

_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%d.%m.%Y",
    "%d-%m-%y",
    "%d/%m/%y",
    "%d %b %Y",
    "%d %B %Y",
    "%b %d, %Y",
    "%B %d, %Y",
)

_DAY_FIRST_PATTERN = re.compile(r"(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)")


def _parse_date(value: str | None) -> datetime | None:
    if not value:
        return None

    text = str(value).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def extract_day_first_dates(text: str | None) -> list[str]:
    """Return every ``DD-MM-YYYY`` style date in ``text`` as ``YYYY-MM-DD``.

    Used to protect against an LLM reading "01-02-2027" as 2 January.
    """
    found: list[str] = []
    for day, month, year in _DAY_FIRST_PATTERN.findall(text or ""):
        try:
            found.append(date(int(year), int(month), int(day)).isoformat())
        except ValueError:
            continue
    return found


def _nights_for(duration_days: int | None) -> int:
    """A 3-day trip is 2 nights; every stay needs at least one night."""
    try:
        days = int(duration_days or 0)
    except (TypeError, ValueError):
        days = 0
    return max(1, days - 1)


def _roll_forward(start: datetime, today: date) -> datetime:
    """Shift a past date to its next future occurrence (LLMs guess old years)."""
    shifted = start
    for _ in range(3):
        if shifted.date() >= today:
            break
        try:
            shifted = shifted.replace(year=shifted.year + 1)
        except ValueError:  # 29 Feb
            shifted = shifted + timedelta(days=365)
    return shifted


def calculate_trip_dates(
    start_date: str | None,
    end_date: str | None,
    duration_days: int | None,
    today: date | None = None,
):
    """Return ``(check_in, check_out)`` as ``YYYY-MM-DD`` strings.

    * Explicit start and end dates are used as given.
    * With only a start date, ``duration_days - 1`` nights are added.
    * Dates in the past are rolled forward to the next future occurrence,
      because search providers reject past dates.
    """
    today = today or date.today()
    nights = _nights_for(duration_days)

    parsed_start = _parse_date(start_date)
    parsed_end = _parse_date(end_date)

    if parsed_start:
        original_start = parsed_start
        parsed_start = _roll_forward(parsed_start, today)
        if parsed_end:
            parsed_end = parsed_end + (parsed_start - original_start)

    if parsed_start and parsed_end:
        if parsed_end <= parsed_start:
            parsed_end = parsed_start + timedelta(days=nights)
        return (
            parsed_start.strftime("%Y-%m-%d"),
            parsed_end.strftime("%Y-%m-%d"),
        )

    if parsed_start:
        check_out = parsed_start + timedelta(days=nights)
        return (
            parsed_start.strftime("%Y-%m-%d"),
            check_out.strftime("%Y-%m-%d"),
        )

    check_in = datetime.combine(today, datetime.min.time()) + timedelta(days=30)
    check_out = check_in + timedelta(days=nights)
    return (
        check_in.strftime("%Y-%m-%d"),
        check_out.strftime("%Y-%m-%d"),
    )


def trip_nights(check_in: str, check_out: str) -> int:
    try:
        d1 = datetime.strptime(check_in, "%Y-%m-%d")
        d2 = datetime.strptime(check_out, "%Y-%m-%d")
        return max(1, (d2 - d1).days)
    except (TypeError, ValueError):
        return 1
