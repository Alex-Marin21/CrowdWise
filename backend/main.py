"""CrowdWise API. JSON shapes and error codes: shared/contract.md."""
import json
from http import HTTPStatus

import networkx as nx
from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import crowd, replay, routing

STANDS = json.loads((replay.ROOT / "shared" / "stands.json").read_text(encoding="utf-8"))["stands"]

app = FastAPI(title="CrowdWise AI")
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
    return error(400, "missing_parameter", f"Missing parameter '{first['loc'][-1]}'")


@app.exception_handler(StarletteHTTPException)
def on_http_error(request: Request, e: StarletteHTTPException):
    return error(e.status_code, HTTPStatus(e.status_code).name.lower(), str(e.detail))


@app.exception_handler(Exception)
def on_unexpected_error(request: Request, e: Exception):
    return error(500, "internal_error", "Internal server error")  # uvicorn logs the traceback


def invalid_minutes_ahead() -> JSONResponse:
    return error(400, "invalid_minutes_ahead", "minutes_ahead must be 0, 15, 30 or 60")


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
        return STANDS
    check_zone(zone_id)
    return [s for s in STANDS if s["zone_id"] == zone_id]


@app.get("/api/state")
def state(minutes_ahead: int = 0):
    if minutes_ahead not in crowd.MINUTES_AHEAD:
        return invalid_minutes_ahead()
    return crowd.get_state(minutes_ahead)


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
