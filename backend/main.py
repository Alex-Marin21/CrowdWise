"""CrowdWise API. JSON shapes and error codes: shared/contract.md."""
from datetime import datetime, timedelta
from http import HTTPStatus

import networkx as nx
from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import crowd, replay, routing


async def demo_panel(demo_offset: int = Query(0, ge=-10**9, le=10**9), demo_rain: str | None = None):
    """The hidden demo panel moves the clock and the rain, only for the phone that sends these.
    async: so the endpoint, which runs in a worker thread, gets a copy of these values."""
    if demo_rain not in (None, "off"):
        try:
            if datetime.fromisoformat(demo_rain).tzinfo:
                raise ValueError
        except ValueError:
            raise ApiError(400, "invalid_demo", "demo_rain must be 'off' or a local time like 2026-07-17T23:20:00")
    replay.demo_offset.set(demo_offset)
    crowd.demo_rain.set(demo_rain)


app = FastAPI(title="CrowdWise AI", dependencies=[Depends(demo_panel)])
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"],
                   allow_methods=["*"], allow_headers=["*"])


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


@app.exception_handler(ApiError)
def on_api_error(request: Request, e: ApiError):
    return error(e.status, e.code, e.message)


@app.exception_handler(RequestValidationError)
def on_validation_error(request: Request, e: RequestValidationError):
    first = e.errors()[0]
    if first["loc"][-1] == "minutes_ahead":
        return invalid_minutes_ahead()
    if first["loc"][-1] in ("rain_start", "rain_end"):
        return invalid_rain()
    if first["loc"][-1] == "demo_offset":
        return error(400, "invalid_demo", "demo_offset must be a number of seconds")
    return error(400, "missing_parameter", f"Missing parameter '{first['loc'][-1]}'")


@app.exception_handler(StarletteHTTPException)
def on_http_error(request: Request, e: StarletteHTTPException):
    return error(e.status_code, HTTPStatus(e.status_code).name.lower(), str(e.detail))


@app.exception_handler(Exception)
def on_unexpected_error(request: Request, e: Exception):
    return error(500, "internal_error", "Internal server error")  # uvicorn logs the traceback


def invalid_minutes_ahead() -> JSONResponse:
    return error(400, "invalid_minutes_ahead", "minutes_ahead must be 0, 15, 30 or 60")


def invalid_rain() -> JSONResponse:
    return error(400, "invalid_rain", "rain_start and rain_end must both be local times like 2026-07-17T23:40:00, start before end")


def check_zone(zone_id: str) -> None:
    if zone_id not in crowd.ZONE_IDS:
        raise ApiError(404, "unknown_zone", f"Zone '{zone_id}' does not exist")


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "replay", "time": replay.clock.now().isoformat()}


@app.get("/api/zones")
def zones():
    return crowd.ZONES


@app.get("/api/stands")
def stands(zone_id: str | None = None):
    if zone_id is None:
        return crowd.STANDS
    check_zone(zone_id)
    return [s for s in crowd.STANDS if s["zone_id"] == zone_id]


@app.get("/api/state")
def state(minutes_ahead: int = 0, rain_start: datetime | None = None, rain_end: datetime | None = None):
    """rain_start + rain_end (optional) = another rain forecast than the one in the data."""
    if minutes_ahead not in crowd.MINUTES_AHEAD:
        return invalid_minutes_ahead()
    if rain_start is None and rain_end is None:
        return crowd.get_state(minutes_ahead)
    if rain_start is None or rain_end is None or rain_start.tzinfo or rain_end.tzinfo or rain_start >= rain_end:
        return invalid_rain()
    return crowd.get_state(minutes_ahead, (rain_start.isoformat(), rain_end.isoformat()))


def counts_in(now: datetime, minutes_ahead: int) -> dict[str, int]:
    return crowd.predictions(now, crowd.rain_forecast(now))[minutes_ahead] if minutes_ahead else crowd.counts_at(now)


def density_in(now: datetime, minutes_ahead: int) -> dict[str, float]:
    counts = counts_in(now, minutes_ahead)
    return {z["id"]: counts[z["id"]] / z["capacity"] for z in crowd.ZONES}


@app.get("/api/evacuation")
def evacuation(incident_zone: str | None = None, minutes_ahead: int = 0):
    """Which gate each zone should use, the route (around the incident zone) and how long it takes."""
    if minutes_ahead not in crowd.MINUTES_AHEAD:
        return invalid_minutes_ahead()
    if incident_zone is not None:
        check_zone(incident_zone)
    from prediction.evacuation import evacuation_plan  # here: a broken module must not stop the server

    now = replay.clock.now()
    counts = counts_in(now, minutes_ahead)
    return {"time": (now + timedelta(minutes=minutes_ahead)).isoformat(), "minutes_ahead": minutes_ahead,
            **evacuation_plan(counts, incident_zone)}


@app.get("/api/balance")
def balance():
    """The queues now, if everyone gets the same tip, and if CrowdWise spreads the people (balance.py)."""
    from .balance import balance as spread  # here: balance.py is a demo extra, the server starts without it

    now = replay.clock.now()
    return {"time": now.isoformat(), **spread(density_in(now, 0))}


@app.get("/api/command")
def command_center():
    """Desktop Command Center: the problems of the next hour and the best fix found for each (command.py)."""
    from . import command  # here, like balance.py: the server starts without it

    return command.report(replay.clock.now())


@app.get("/api/command/timeline")
def command_timeline():
    """People per zone since opening time and the predictions, for the charts of the Command Center."""
    from . import command

    return command.timeline(replay.clock.now())


def whatif_time(at: datetime | None) -> datetime:
    now = at or replay.clock.now()
    if now.tzinfo or not crowd.counts_at(now):
        raise ApiError(400, "invalid_time", "at must be a local time when the park is open, like 2026-07-17T23:20:00")
    return now


@app.get("/api/whatif/shows")
def whatif_shows():
    """The shows of this evening that the organizer can still move. `time` goes back as `at` in /api/whatif."""
    from . import whatif

    now = replay.clock.now()
    return {"time": now.isoformat(), "shows": whatif.shows(now)}


@app.get("/api/whatif")
def what_if(show: str | None = None, shift: int = 0, close_gate: str | None = None, at: datetime | None = None):
    """The rest of the evening with the program and with one change: a moved show or a closed gate."""
    from . import whatif

    now = whatif_time(at)
    if close_gate is not None:
        if close_gate not in whatif.GATES:
            raise ApiError(404, "unknown_gate", f"Gate '{close_gate}' does not exist")
        return whatif.close_gate(now, close_gate)
    option = next((s for s in whatif.shows(now) if s["id"] == show), None)
    if option is None:
        raise ApiError(404, "unknown_show", f"Show '{show}' cannot be moved")
    if shift not in option["shifts"]:
        raise ApiError(400, "invalid_shift", f"shift must be one of {option['shifts']}")
    return whatif.move_show(now, show, shift)


@app.get("/api/route")
def route(frm: str = Query(alias="from"), to: str = Query(), minutes_ahead: int = 0):
    if minutes_ahead not in crowd.MINUTES_AHEAD:
        return invalid_minutes_ahead()
    check_zone(frm)
    check_zone(to)
    try:
        return routing.find_route(frm, to, minutes_ahead)
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        raise ApiError(404, "no_route", f"No route from '{frm}' to '{to}'")
