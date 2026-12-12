"""The app's data source: replays history.csv on an accelerated clock (contract section 10)."""
import csv
import os
import time
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STEP = timedelta(minutes=5)


def load_history() -> dict[datetime, dict[str, int]]:
    history: dict[datetime, dict[str, int]] = {}
    with open(ROOT / "nibiru" / "data" / "history.csv", newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            t = datetime.fromisoformat(row["timestamp"])
            history.setdefault(t, {})[row["zone_id"]] = int(row["people_count"])
    return history


HISTORY = load_history()


def floor_step(t: datetime) -> datetime:
    return t.replace(minute=t.minute - t.minute % 5, second=0, microsecond=0)


def counts_at(t: datetime) -> dict[str, int] | None:
    """People per zone at t, or None when the park is closed (04:00-14:00) or t is outside the data."""
    return HISTORY.get(floor_step(t))


class ReplayClock:
    """Runs from `start` to closing time (04:00), then loops, so the demo never runs out of data."""

    def __init__(self, start: datetime, speed: float):
        if speed <= 0:
            raise ValueError("REPLAY_SPEED must be > 0")
        end = floor_step(start)
        while end + STEP in HISTORY:
            end += STEP
        if floor_step(start) not in HISTORY or end <= start:
            raise ValueError(f"REPLAY_START {start.isoformat()} is not inside opening hours in history.csv")
        self.start = start
        self.speed = speed
        self.window = (end - start).total_seconds()
        self.started = time.monotonic()

    def now(self) -> datetime:
        elapsed = (time.monotonic() - self.started) * self.speed
        return (self.start + timedelta(seconds=elapsed % self.window)).replace(microsecond=0)


clock = ReplayClock(
    datetime.fromisoformat(os.getenv("REPLAY_START", "2026-07-17T21:00:00")),
    float(os.getenv("REPLAY_SPEED", "10")),
)
