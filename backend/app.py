import asyncio
import csv
import io
import json
import os
import sqlite3
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent
GRAPH_PATH = ROOT / "public" / "graph.json"
DB_PATH = Path(os.getenv("DATABASE_PATH", ROOT / "data" / "imdx.sqlite3"))
DAY_SECONDS = float(os.getenv("DAY_SECONDS", "86400"))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

USERS = {
    "maya": {"id": "maya", "name": "maya.chen", "role": "consumer"},
    "leo": {"id": "leo", "name": "leo.patel", "role": "consumer"},
    "iris": {"id": "iris", "name": "iris.jack", "role": "owner"},
    "jack": {"id": "jack", "name": "jack.owner", "role": "owner"},
    "avery": {"id": "avery", "name": "avery.singh", "role": "auditor"},
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA busy_timeout = 10000")
    return con


def init_db() -> None:
    with connect() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, role TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS datasets (
              id TEXT PRIMARY KEY, name TEXT NOT NULL, layer TEXT NOT NULL,
              sensitivity TEXT NOT NULL, owner_team TEXT NOT NULL,
              description TEXT, row_count_approx INTEGER, last_updated TEXT
            );
            CREATE TABLE IF NOT EXISTS edges (
              source TEXT NOT NULL, target TEXT NOT NULL,
              PRIMARY KEY(source, target),
              FOREIGN KEY(source) REFERENCES datasets(id),
              FOREIGN KEY(target) REFERENCES datasets(id)
            );
            CREATE TABLE IF NOT EXISTS requests (
              id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, consumer_id TEXT NOT NULL,
              purpose TEXT NOT NULL, requested_days INTEGER NOT NULL,
              granted_days INTEGER, status TEXT NOT NULL, requested_at TEXT NOT NULL,
              decided_at TEXT, expires_at TEXT, decided_by TEXT, reason TEXT,
              version INTEGER NOT NULL DEFAULT 0,
              FOREIGN KEY(dataset_id) REFERENCES datasets(id),
              FOREIGN KEY(consumer_id) REFERENCES users(id)
            );
            CREATE TABLE IF NOT EXISTS audit_events (
              id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT,
              actor_id TEXT NOT NULL, actor_name TEXT NOT NULL, timestamp TEXT NOT NULL,
              from_state TEXT NOT NULL, to_state TEXT NOT NULL,
              reason TEXT NOT NULL, requested_days INTEGER, granted_days INTEGER
            );
            CREATE TRIGGER IF NOT EXISTS audit_no_update
            BEFORE UPDATE ON audit_events BEGIN
              SELECT RAISE(ABORT, 'audit events are append-only');
            END;
            CREATE TRIGGER IF NOT EXISTS audit_no_delete
            BEFORE DELETE ON audit_events BEGIN
              SELECT RAISE(ABORT, 'audit events are append-only');
            END;
            """
        )
        con.executemany(
            """INSERT INTO users(id,name,role) VALUES(?,?,?)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name, role=excluded.role""",
            [(u["id"], u["name"], u["role"]) for u in USERS.values()],
        )
        if con.execute("SELECT COUNT(*) FROM datasets").fetchone()[0] == 0:
            graph = json.loads(GRAPH_PATH.read_text(encoding="utf-8"))
            con.executemany(
                """INSERT INTO datasets(id,name,layer,sensitivity,owner_team,description,row_count_approx,last_updated)
                   VALUES(?,?,?,?,?,?,?,?)""",
                [
                    (
                        n["id"], n["name"], n["layer"], n["sensitivity"],
                        json.dumps(n["owner_team"]), n["description"],
                        n["row_count_approx"], n["last_updated"],
                    )
                    for n in graph["nodes"]
                ],
            )
            con.executemany(
                "INSERT OR IGNORE INTO edges(source,target) VALUES(?,?)",
                [(e["source"], e["target"]) for e in graph["edges"]],
            )
        if con.execute("SELECT COUNT(*) FROM requests").fetchone()[0] == 0:
            now = iso(utcnow())
            con.execute(
                """INSERT INTO requests(id,dataset_id,consumer_id,purpose,requested_days,status,requested_at)
                   VALUES(?,?,?,?,?,?,?)""",
                ("req_1004", "n0061", "maya", "Validate the new transaction raw schema before the reporting release.", 7, "pending", now),
            )
            con.execute(
                """INSERT INTO requests(id,dataset_id,consumer_id,purpose,requested_days,granted_days,status,requested_at,decided_at,expires_at,decided_by,reason)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                ("req_1008", "n0233", "maya", "Quarterly retention analysis for the customer success planning cycle.", 30, 14,
                 "approved", now, now, iso(utcnow() + timedelta(seconds=14 * DAY_SECONDS)), "iris.jack", "Approved for the planning window only."),
            )
            con.execute(
                """INSERT INTO audit_events(request_id,actor_id,actor_name,timestamp,from_state,to_state,reason,requested_days,granted_days)
                   VALUES(?,?,?,?,?,?,?,?,?)""",
                ("req_1004", "maya", "maya.chen", now, "-", "pending", "Validate the new transaction raw schema before the reporting release.", 7, None),
            )
            con.execute(
                """INSERT INTO audit_events(request_id,actor_id,actor_name,timestamp,from_state,to_state,reason,requested_days,granted_days)
                   VALUES(?,?,?,?,?,?,?,?,?)""",
                ("req_1008", "iris", "iris.jack", now, "pending", "approved", "Approved for the planning window only.", 30, 14),
            )


init_db()
decision_lock = threading.Lock()
subscribers: list[asyncio.Queue] = []


class RequestCreate(BaseModel):
    dataset_id: str
    purpose: str = Field(min_length=20)
    requested_days: int = Field(ge=1, le=90)


class Decision(BaseModel):
    action: str
    reason: str = Field(min_length=1)
    granted_days: Optional[int] = Field(default=None, ge=1, le=90)


def current_user(x_user: Optional[str] = Header(default=None)) -> dict:
    if not x_user or x_user not in USERS:
        raise HTTPException(status_code=401, detail="Missing or invalid X-User")
    return USERS[x_user]


app = FastAPI(title="IMDX Data Access Console API", version="1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def notify(payload: dict) -> None:
    for queue in list(subscribers):
        queue.put_nowait(payload)


def audit(con, request_id, user, from_state, to_state, reason, requested_days=None, granted_days=None):
    con.execute(
        """INSERT INTO audit_events(request_id,actor_id,actor_name,timestamp,from_state,to_state,reason,requested_days,granted_days)
           VALUES(?,?,?,?,?,?,?,?,?)""",
        (request_id, user["id"], user["name"], iso(utcnow()), from_state, to_state, reason, requested_days, granted_days),
    )


def expire_requests(con) -> None:
    now = utcnow()
    rows = con.execute(
        "SELECT id, consumer_id, expires_at, granted_days FROM requests WHERE status='approved' AND expires_at IS NOT NULL"
    ).fetchall()
    for row in rows:
        expiry = datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00"))
        if now >= expiry:
            con.execute(
                "UPDATE requests SET status='expired', decided_at=?, decided_by=? WHERE id=?",
                (iso(now), "system", row["id"]),
            )
            actor = {"id": "system", "name": "system", "role": "system"}
            audit(con, row["id"], actor, "approved", "expired", "Access duration elapsed", row["granted_days"], row["granted_days"])


@app.get("/health")
def health():
    with connect() as con:
        expire_requests(con)
    return {"ok": True}


@app.get("/datasets")
def datasets(
    q: str = "",
    sensitivity: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    user: dict = Depends(current_user),
):
    del user
    where = []
    args = []
    if q:
        where.append("(name LIKE ? OR description LIKE ?)")
        args.extend([f"%{q}%", f"%{q}%"])
    if sensitivity:
        where.append("sensitivity = ?")
        args.append(sensitivity)
    clause = ("WHERE " + " AND ".join(where)) if where else ""
    with connect() as con:
        total = con.execute(f"SELECT COUNT(*) FROM datasets {clause}", args).fetchone()[0]
        rows = con.execute(
            f"SELECT * FROM datasets {clause} ORDER BY id LIMIT ? OFFSET ?", args + [page_size, (page - 1) * page_size]
        ).fetchall()
    return {
        "items": [dict(r) | {"owner_team": json.loads(r["owner_team"])} for r in rows],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@app.get("/datasets/{dataset_id}")
def dataset(dataset_id: str, user: dict = Depends(current_user)):
    del user
    with connect() as con:
        row = con.execute("SELECT * FROM datasets WHERE id=?", (dataset_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Dataset not found")
    return dict(row) | {"owner_team": json.loads(row["owner_team"])}


@app.get("/datasets/{dataset_id}/impact")
def impact(dataset_id: str, user: dict = Depends(current_user)):
    del user
    with connect() as con:
        if not con.execute("SELECT 1 FROM datasets WHERE id=?", (dataset_id,)).fetchone():
            raise HTTPException(404, "Dataset not found")
        downstream = set()
        frontier = [dataset_id]
        while frontier:
            source = frontier.pop()
            targets = [r[0] for r in con.execute("SELECT target FROM edges WHERE source=?", (source,)).fetchall()]
            for target in targets:
                if target not in downstream:
                    downstream.add(target)
                    frontier.append(target)
        placeholders = ",".join("?" for _ in downstream) if downstream else ""
        active = []
        expire_requests(con)
        if downstream:
            active = con.execute(
                f"""SELECT r.id,r.dataset_id,r.consumer_id,r.granted_days,r.expires_at,d.name
                    FROM requests r JOIN datasets d ON d.id=r.dataset_id
                    WHERE r.status='approved' AND r.dataset_id IN ({placeholders})""",
                list(downstream),
            ).fetchall()
    return {
        "dataset_id": dataset_id,
        "downstream_dataset_ids": sorted(downstream),
        "affected_active_requests": [dict(r) for r in active],
    }


@app.post("/requests", status_code=201)
def create_request(body: RequestCreate, user: dict = Depends(current_user)):
    if user["role"] != "consumer":
        raise HTTPException(403, "Only consumers can request access")
    if len(body.purpose.strip()) < 20:
        raise HTTPException(422, "Purpose must be at least 20 characters")
    with connect() as con:
        dataset = con.execute("SELECT id FROM datasets WHERE id=?", (body.dataset_id,)).fetchone()
        if not dataset:
            raise HTTPException(404, "Dataset not found")
        request_id = f"req_{utcnow().strftime('%H%M%S%f')}"
        now = iso(utcnow())
        con.execute(
            """INSERT INTO requests(id,dataset_id,consumer_id,purpose,requested_days,status,requested_at)
               VALUES(?,?,?,?,?,?,?)""",
            (request_id, body.dataset_id, user["id"], body.purpose.strip(), body.requested_days, "pending", now),
        )
        audit(con, request_id, user, "-", "pending", body.purpose.strip(), body.requested_days, None)
    payload = {"type": "request.created", "request_id": request_id, "status": "pending"}
    notify(payload)
    return get_request(request_id, user)


@app.get("/requests")
def list_requests(user: dict = Depends(current_user)):
    with connect() as con:
        expire_requests(con)
        if user["role"] == "consumer":
            rows = con.execute(
                "SELECT r.*,u.name consumer_name,d.name dataset_name,d.owner_team FROM requests r "
                "JOIN users u ON u.id=r.consumer_id JOIN datasets d ON d.id=r.dataset_id "
                "WHERE r.consumer_id=? ORDER BY r.requested_at DESC",
                (user["id"],),
            ).fetchall()
        elif user["role"] == "owner":
            owner_key = user["name"].split(".")[0]
            rows = con.execute(
                "SELECT r.*,u.name consumer_name,d.name dataset_name,d.owner_team FROM requests r "
                "JOIN users u ON u.id=r.consumer_id JOIN datasets d ON d.id=r.dataset_id "
                "WHERE r.status='pending' AND d.owner_team LIKE ? ORDER BY r.requested_at DESC",
                (f'%"{owner_key}"%',),
            ).fetchall()
        else:
            rows = con.execute(
                "SELECT r.*,u.name consumer_name,d.name dataset_name,d.owner_team FROM requests r "
                "JOIN users u ON u.id=r.consumer_id JOIN datasets d ON d.id=r.dataset_id "
                "ORDER BY r.requested_at DESC"
            ).fetchall()
    return [serialize_request(row) for row in rows]


@app.get("/requests/{request_id}")
def get_request(request_id: str, user: dict = Depends(current_user)):
    with connect() as con:
        expire_requests(con)
        row = con.execute(
            "SELECT r.*,u.name consumer_name,d.name dataset_name,d.owner_team FROM requests r "
            "JOIN users u ON u.id=r.consumer_id JOIN datasets d ON d.id=r.dataset_id WHERE r.id=?",
            (request_id,),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Request not found")
    if user["role"] == "consumer" and row["consumer_id"] != user["id"]:
        raise HTTPException(403, "You cannot read another consumer's request")
    return serialize_request(row)


@app.post("/requests/{request_id}/decision")
def decide(request_id: str, body: Decision, user: dict = Depends(current_user)):
    if user["role"] != "owner":
        raise HTTPException(403, "Only owners can decide requests")
    if body.action not in ("approved", "denied"):
        raise HTTPException(422, "Action must be approved or denied")

    with decision_lock:
        with connect() as con:
            expire_requests(con)
            row = con.execute(
                "SELECT r.*,d.owner_team FROM requests r JOIN datasets d ON d.id=r.dataset_id WHERE r.id=?",
                (request_id,),
            ).fetchone()
            if not row:
                raise HTTPException(404, "Request not found")
            owners = json.loads(row["owner_team"])
            if user["name"].split(".")[0] not in owners:
                raise HTTPException(403, "You are not an owner of this dataset")
            if row["status"] != "pending":
                raise HTTPException(
                    409,
                    f"This request is already {row['status']}{' by ' + row['decided_by'] if row['decided_by'] else ''}",
                )
            now = iso(utcnow())
            granted = None
            expires = None
            if body.action == "approved":
                granted = body.granted_days if body.granted_days is not None else row["requested_days"]
                granted = min(granted, row["requested_days"])
                expires = iso(utcnow() + timedelta(seconds=granted * DAY_SECONDS))
            con.execute(
                """UPDATE requests SET status=?, granted_days=?, decided_at=?, expires_at=?, decided_by=?, reason=?, version=version+1
                   WHERE id=? AND status='pending'""",
                (body.action, granted, now, expires, user["name"], body.reason, request_id),
            )
            audit(con, request_id, user, "pending", body.action, body.reason, row["requested_days"], granted)
    payload = {"type": "request.changed", "request_id": request_id, "status": body.action, "actor": user["name"]}
    notify(payload)
    return get_request(request_id, user)


@app.post("/requests/{request_id}/revoke")
def revoke(request_id: str, body: Decision, user: dict = Depends(current_user)):
    if user["role"] != "owner":
        raise HTTPException(403, "Only owners can revoke access")
    with decision_lock:
        with connect() as con:
            row = con.execute("SELECT r.*,d.owner_team FROM requests r JOIN datasets d ON d.id=r.dataset_id WHERE r.id=?", (request_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Request not found")
            if row["status"] != "approved":
                raise HTTPException(409, f"This request is already {row['status']}")
            owners = json.loads(row["owner_team"])
            if user["name"].split(".")[0] not in owners:
                raise HTTPException(403, "You are not an owner of this dataset")
            con.execute("UPDATE requests SET status='revoked', decided_at=?, decided_by=?, reason=? WHERE id=?", (iso(utcnow()), user["name"], body.reason, request_id))
            audit(con, request_id, user, "approved", "revoked", body.reason, row["requested_days"], row["granted_days"])
    notify({"type": "request.changed", "request_id": request_id, "status": "revoked", "actor": user["name"]})
    return get_request(request_id, user)


@app.get("/audit")
def audit_list(
    user: dict = Depends(current_user),
    action: Optional[str] = None,
    q: Optional[str] = None,
):
    with connect() as con:
        if user["role"] == "auditor":
            sql = """SELECT a.*,r.dataset_id,d.name dataset_name FROM audit_events a
                     LEFT JOIN requests r ON r.id=a.request_id
                     LEFT JOIN datasets d ON d.id=r.dataset_id WHERE 1=1"""
            args = []
        elif user["role"] == "consumer":
            sql = """SELECT a.*,r.dataset_id,d.name dataset_name FROM audit_events a
                     JOIN requests r ON r.id=a.request_id
                     LEFT JOIN datasets d ON d.id=r.dataset_id
                     WHERE r.consumer_id=?"""
            args = [user["id"]]
        else:
            raise HTTPException(403, "Owners cannot read the global audit timeline")
        if action:
            sql += " AND a.to_state=?"
            args.append(action)
        if q:
            sql += " AND (a.actor_name LIKE ? OR d.name LIKE ? OR a.reason LIKE ?)"
            args.extend([f"%{q}%"] * 3)
        sql += " ORDER BY a.timestamp DESC"
        rows = con.execute(sql, args).fetchall()
    return [dict(r) for r in rows]


@app.get("/audit/export")
def audit_export(user: dict = Depends(current_user)):
    events = audit_list(user=user)
    out = io.StringIO()
    writer = csv.DictWriter(
        out,
        fieldnames=["timestamp", "actor_name", "from_state", "to_state", "reason", "dataset_name", "requested_days", "granted_days"],
        extrasaction="ignore",
    )
    writer.writeheader()
    writer.writerows(events)
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="imdx-audit.csv"'},
    )


@app.get("/events")
async def events(request: Request, x_user: str = Query(...)):
    if x_user not in USERS:
        raise HTTPException(401, "Missing or invalid x_user")
    user = USERS[x_user]
    queue: asyncio.Queue = asyncio.Queue()
    subscribers.append(queue)

    async def stream():
        try:
            yield "retry: 3000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=15)
                    yield f"data: {json.dumps(payload)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            subscribers.remove(queue)

    del user
    return StreamingResponse(stream(), media_type="text/event-stream")


def serialize_request(row):
    return {
        "id": row["id"],
        "dataset_id": row["dataset_id"],
        "dataset_name": row["dataset_name"],
        "consumer_id": row["consumer_id"],
        "consumer": row["consumer_name"],
        "purpose": row["purpose"],
        "requested_days": row["requested_days"],
        "granted_days": row["granted_days"],
        "status": row["status"],
        "requested_at": row["requested_at"],
        "decided_at": row["decided_at"],
        "expires_at": row["expires_at"],
        "decided_by": row["decided_by"],
        "reason": row["reason"],
        "owner_team": json.loads(row["owner_team"]),
    }
