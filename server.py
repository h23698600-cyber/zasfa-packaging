"""Zasfa Packaging Company, Faridabad — Production Backend & Static Server.

Provides:
- SQLite persistence for packaging quote inquiries and CAD estimate logs
- Authoritative /api/estimate calculator matching the frontend CAD estimator
- Public /api/quotes submission and /api/quotes/track status lookup
- Key-authenticated /api/admin/quotes management + CSV export
- Static asset serving with path-traversal protection
"""

from __future__ import annotations

import csv
import hmac
import io
import json
import mimetypes
import os
import re
import secrets
import smtplib
import socket
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = ROOT_DIR / "data" / "zasfa_packaging.db"
IST = timezone(timedelta(hours=5, minutes=30))

VALID_STATUSES = ("new", "sampling", "quoted", "approved", "archived")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^[+\d][\d\s\-()]{6,22}$")

CATEGORY_META = {
    "carton": {"lead": "7–9 Working Days", "tooling": "Laser Die + CTP Plates"},
    "mailer": {"lead": "8–10 Working Days", "tooling": "E-Flute Rotary/Flatbed Die"},
    "shipper": {"lead": "5–7 Working Days", "tooling": "RSC Slotting + Flexo Stereo"},
    "rigid": {"lead": "12–15 Working Days", "tooling": "Grooving + Foil Brass Die"},
}

STOCK_RATES = {
    "300fbb": 58.0,
    "350fbb": 70.0,
    "eflute": 84.0,
    "5ply": 96.0,
    "kappa": 295.0,
}

PRINT_MULTIPLIERS = {
    "1c": 1.0,
    "4c": 1.18,
    "6c": 1.34,
}

FINISH_ADDONS = {
    "aqueous": 6.0,
    "matte": 15.0,
    "spotuv": 34.0,
}


def now_ist_iso() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def get_admin_key() -> str:
    return os.environ.get("ZASFA_ADMIN_KEY", "zasfa-admin-2026")


def get_db_path() -> Path:
    custom = os.environ.get("ZASFA_DB_PATH")
    return Path(custom) if custom else DEFAULT_DB_PATH


@contextmanager
def get_conn(db_path: Path | None = None):
    path = db_path or get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path | None = None) -> None:
    """Initialize SQLite schema for quotes and estimate telemetry."""
    with get_conn(db_path) as conn:
        conn.executescript(
            """
            PRAGMA journal_mode = WAL;

            CREATE TABLE IF NOT EXISTS quotes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ref_id TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                company TEXT NOT NULL,
                phone TEXT NOT NULL,
                email TEXT NOT NULL,
                spec_text TEXT NOT NULL,
                category TEXT DEFAULT '',
                dimensions TEXT DEFAULT '',
                board_stock TEXT DEFAULT '',
                print_finish TEXT DEFAULT '',
                quantity INTEGER DEFAULT 0,
                estimated_rate TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'new',
                admin_notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_quotes_ref_id ON quotes(ref_id);
            CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);

            CREATE TABLE IF NOT EXISTS estimates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                stock TEXT NOT NULL,
                length_mm INTEGER NOT NULL,
                width_mm INTEGER NOT NULL,
                height_mm INTEGER NOT NULL,
                print_type TEXT NOT NULL,
                finish TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                flat_w INTEGER NOT NULL,
                flat_h INTEGER NOT NULL,
                unit_low REAL NOT NULL,
                unit_high REAL NOT NULL,
                batch_low REAL NOT NULL,
                batch_high REAL NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )


def clamp_int(value: Any, low: int, high: int, default: int) -> int:
    try:
        num = int(float(value))
    except (TypeError, ValueError):
        return default
    return max(low, min(high, num))


def calculate_estimate(payload: dict[str, Any]) -> dict[str, Any]:
    """Compute structural flat blank dimensions and ex-works Faridabad pricing."""
    category = str(payload.get("category", "carton"))
    if category not in CATEGORY_META:
        category = "carton"

    stock = str(payload.get("stock", "300fbb"))
    if stock not in STOCK_RATES:
        stock = "300fbb"

    print_type = str(payload.get("print", "4c"))
    if print_type not in PRINT_MULTIPLIERS:
        print_type = "4c"

    finish = str(payload.get("finish", "aqueous"))
    if finish not in FINISH_ADDONS:
        finish = "aqueous"

    length_mm = clamp_int(payload.get("length", 180), 40, 800, 180)
    width_mm = clamp_int(payload.get("width", 120), 30, 600, 120)
    height_mm = clamp_int(payload.get("height", 65), 20, 500, 65)
    quantity = clamp_int(payload.get("quantity", 5000), 100, 500000, 5000)

    glue_flap = 35 if category == "shipper" else 16
    tuck_flap = round(width_mm * 0.5) if category == "shipper" else 22
    flat_w = 2 * length_mm + 2 * width_mm + glue_flap
    flat_h = height_mm + 2 * (width_mm + tuck_flap)
    area_sqm = (flat_w * flat_h) / 1_000_000.0

    setup_overhead = 14500.0 if category == "rigid" else 7500.0
    per_unit_setup = setup_overhead / quantity
    base_material = area_sqm * STOCK_RATES[stock]
    finish_cost = area_sqm * FINISH_ADDONS[finish]
    conversion = 18.5 if category == "rigid" else (5.2 if category == "shipper" else 2.8)

    unit_mid = (base_material + finish_cost) * PRINT_MULTIPLIERS[print_type] + conversion + per_unit_setup
    unit_low = round(max(2.5, unit_mid * 0.92), 2)
    unit_high = round(max(3.0, unit_mid * 1.08), 2)

    meta = CATEGORY_META[category]
    return {
        "category": category,
        "stock": stock,
        "length": length_mm,
        "width": width_mm,
        "height": height_mm,
        "print": print_type,
        "finish": finish,
        "quantity": quantity,
        "flatW": flat_w,
        "flatH": flat_h,
        "unitLow": unit_low,
        "unitHigh": unit_high,
        "batchLow": round(unit_low * quantity),
        "batchHigh": round(unit_high * quantity),
        "tooling": meta["tooling"],
        "leadTime": meta["lead"],
    }


def validate_quote_payload(data: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    """Validate and sanitize an incoming quote submission."""
    if not isinstance(data, dict):
        return None, "Invalid JSON payload."

    name = str(data.get("name", "")).strip()
    company = str(data.get("company", "")).strip()
    phone = str(data.get("phone", "")).strip()
    email = str(data.get("email", "")).strip()
    spec_text = str(data.get("spec", "")).strip() or "General Packaging Inquiry"

    if len(name) < 2 or len(name) > 120:
        return None, "Please enter a valid contact name (2–120 characters)."
    if len(company) < 2 or len(company) > 160:
        return None, "Please enter a valid company or brand name."
    if not PHONE_RE.match(phone):
        return None, "Please enter a valid phone or WhatsApp number."
    if not EMAIL_RE.match(email) or len(email) > 160:
        return None, "Please enter a valid work email address."
    if len(spec_text) > 4000:
        return None, "Specification details must be under 4000 characters."

    cleaned = {
        "name": name,
        "company": company,
        "phone": phone,
        "email": email,
        "spec_text": spec_text,
        "category": str(data.get("category", "")).strip()[:64],
        "dimensions": str(data.get("dimensions", "")).strip()[:80],
        "board_stock": str(data.get("boardStock", "")).strip()[:120],
        "print_finish": str(data.get("printFinish", "")).strip()[:160],
        "quantity": clamp_int(data.get("quantity", 0), 0, 10_000_000, 0),
        "estimated_rate": str(data.get("estimatedRate", "")).strip()[:120],
    }
    return cleaned, None


def generate_ref_id(conn: sqlite3.Connection) -> str:
    year = datetime.now(IST).year
    for _ in range(12):
        code = f"ZF-{year}-{1000 + secrets.randbelow(9000)}"
        row = conn.execute("SELECT 1 FROM quotes WHERE ref_id = ?", (code,)).fetchone()
        if row is None:
            return code
    return f"ZF-{year}-{secrets.token_hex(3).upper()}"


def send_optional_email(quote: dict[str, Any]) -> None:
    """Send notification email when ZASFA_SMTP_HOST is configured; never raises."""
    host = os.environ.get("ZASFA_SMTP_HOST")
    if not host:
        return
    try:
        port = int(os.environ.get("ZASFA_SMTP_PORT", "587"))
        user = os.environ.get("ZASFA_SMTP_USER", "")
        password = os.environ.get("ZASFA_SMTP_PASS", "")
        recipient = os.environ.get("ZASFA_NOTIFY_EMAIL", "zasfa.pack@gmail.com")

        msg = EmailMessage()
        msg["Subject"] = f"[Zasfa Quote {quote['ref_id']}] {quote['company']} — {quote['name']}"
        msg["From"] = user or "noreply@zasfapackaging.com"
        msg["To"] = recipient
        msg.set_content(
            f"Reference: {quote['ref_id']}\n"
            f"Name: {quote['name']}\n"
            f"Company: {quote['company']}\n"
            f"Phone: {quote['phone']}\n"
            f"Email: {quote['email']}\n"
            f"Created: {quote['created_at']}\n\n"
            f"Specification:\n{quote['spec_text']}\n"
        )

        with smtplib.SMTP(host, port, timeout=8) as smtp:
            smtp.starttls()
            if user and password:
                smtp.login(user, password)
            smtp.send_message(msg)
    except Exception as exc:
        print(f"[warn] SMTP notification failed: {exc}")


class DualStackHTTPServer(ThreadingHTTPServer):
    """HTTP server accepting both IPv4 and IPv6 connections on localhost/0.0.0.0."""

    address_family = socket.AF_INET6
    allow_reuse_address = True

    def server_bind(self) -> None:
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


class ZasfaRequestHandler(BaseHTTPRequestHandler):
    server_version = "ZasfaPackagingAPI/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Keep logs concise and readable
        print(f"[{now_ist_iso()}] {self.address_string()} - {format % args}")

    def _send_json(self, status: int, payload: Any) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Key")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> tuple[dict[str, Any] | None, str | None]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Invalid Content-Length header."
        if length <= 0 or length > 65536:
            return None, "Request body missing or too large."
        raw = self.rfile.read(length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "Malformed JSON request body."
        if not isinstance(parsed, dict):
            return None, "JSON body must be an object."
        return parsed, None

    def _is_admin_authorized(self) -> bool:
        expected = get_admin_key()
        provided = self.headers.get("X-Admin-Key", "")
        if not provided:
            auth = self.headers.get("Authorization", "")
            if auth.lower().startswith("bearer "):
                provided = auth[7:].strip()
        return bool(provided) and hmac.compare_digest(provided, expected)

    def do_HEAD(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            return
        self._serve_static(parsed.path, head_only=True)

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Key")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/health":
            with get_conn() as conn:
                count = conn.execute("SELECT COUNT(*) FROM quotes").fetchone()[0]
            self._send_json(
                HTTPStatus.OK,
                {"ok": True, "service": "zasfa-packaging-api", "db": "connected", "quotesCount": count},
            )
            return

        if path == "/api/quotes/track":
            ref = (qs.get("ref", [""])[0]).strip().upper()
            if not ref:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Reference ID (ref) is required."})
                return
            with get_conn() as conn:
                row = conn.execute(
                    """
                    SELECT ref_id, company, category, dimensions, quantity, estimated_rate, status, created_at, updated_at
                    FROM quotes WHERE UPPER(ref_id) = ?
                    """,
                    (ref,),
                ).fetchone()
            if not row:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": f"No quote found for {ref}."})
                return
            self._send_json(HTTPStatus.OK, {"ok": True, "quote": dict(row)})
            return

        if path == "/api/admin/quotes":
            if not self._is_admin_authorized():
                self._send_json(HTTPStatus.UNAUTHORIZED, {"ok": False, "error": "Unauthorized. Valid admin key required."})
                return
            status_filter = (qs.get("status", [""])[0]).strip().lower()
            query_text = (qs.get("q", [""])[0]).strip()

            sql = "SELECT * FROM quotes WHERE 1=1"
            params: list[Any] = []
            if status_filter and status_filter in VALID_STATUSES:
                sql += " AND status = ?"
                params.append(status_filter)
            if query_text:
                like = f"%{query_text}%"
                sql += " AND (ref_id LIKE ? OR name LIKE ? OR company LIKE ? OR email LIKE ? OR spec_text LIKE ?)"
                params.extend([like, like, like, like, like])
            sql += " ORDER BY id DESC"

            with get_conn() as conn:
                rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
                counts_rows = conn.execute("SELECT status, COUNT(*) AS cnt FROM quotes GROUP BY status").fetchall()
            counts = {s: 0 for s in VALID_STATUSES}
            for r in counts_rows:
                counts[r["status"]] = r["cnt"]
            counts["total"] = sum(counts.values())

            self._send_json(HTTPStatus.OK, {"ok": True, "counts": counts, "quotes": rows})
            return

        if path == "/api/admin/quotes/export.csv":
            if not self._is_admin_authorized():
                self._send_json(HTTPStatus.UNAUTHORIZED, {"ok": False, "error": "Unauthorized. Valid admin key required."})
                return
            with get_conn() as conn:
                rows = conn.execute("SELECT * FROM quotes ORDER BY id DESC").fetchall()

            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(
                [
                    "ref_id",
                    "status",
                    "name",
                    "company",
                    "phone",
                    "email",
                    "category",
                    "dimensions",
                    "board_stock",
                    "quantity",
                    "estimated_rate",
                    "spec_text",
                    "admin_notes",
                    "created_at",
                ]
            )
            for r in rows:
                writer.writerow(
                    [
                        r["ref_id"],
                        r["status"],
                        r["name"],
                        r["company"],
                        r["phone"],
                        r["email"],
                        r["category"],
                        r["dimensions"],
                        r["board_stock"],
                        r["quantity"],
                        r["estimated_rate"],
                        r["spec_text"],
                        r["admin_notes"],
                        r["created_at"],
                    ]
                )
            data = buf.getvalue().encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="zasfa-quotes.csv"')
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/estimate":
            data, err = self._read_json_body()
            if err or data is None:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": err})
                return
            est = calculate_estimate(data)
            if data.get("save") is True:
                with get_conn() as conn:
                    conn.execute(
                        """
                        INSERT INTO estimates (
                            category, stock, length_mm, width_mm, height_mm, print_type, finish,
                            quantity, flat_w, flat_h, unit_low, unit_high, batch_low, batch_high, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            est["category"],
                            est["stock"],
                            est["length"],
                            est["width"],
                            est["height"],
                            est["print"],
                            est["finish"],
                            est["quantity"],
                            est["flatW"],
                            est["flatH"],
                            est["unitLow"],
                            est["unitHigh"],
                            est["batchLow"],
                            est["batchHigh"],
                            now_ist_iso(),
                        ),
                    )
            self._send_json(HTTPStatus.OK, {"ok": True, "estimate": est})
            return

        if path == "/api/quotes":
            data, err = self._read_json_body()
            if err or data is None:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": err})
                return
            cleaned, val_err = validate_quote_payload(data)
            if val_err or cleaned is None:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": val_err})
                return

            now = now_ist_iso()
            with get_conn() as conn:
                ref_id = generate_ref_id(conn)
                conn.execute(
                    """
                    INSERT INTO quotes (
                        ref_id, name, company, phone, email, spec_text,
                        category, dimensions, board_stock, print_finish, quantity, estimated_rate,
                        status, admin_notes, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '', ?, ?)
                    """,
                    (
                        ref_id,
                        cleaned["name"],
                        cleaned["company"],
                        cleaned["phone"],
                        cleaned["email"],
                        cleaned["spec_text"],
                        cleaned["category"],
                        cleaned["dimensions"],
                        cleaned["board_stock"],
                        cleaned["print_finish"],
                        cleaned["quantity"],
                        cleaned["estimated_rate"],
                        now,
                        now,
                    ),
                )
                saved = dict(conn.execute("SELECT * FROM quotes WHERE ref_id = ?", (ref_id,)).fetchone())

            send_optional_email(saved)
            self._send_json(HTTPStatus.CREATED, {"ok": True, "quote": saved})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "API endpoint not found."})

    def do_PATCH(self) -> None:
        path = urlparse(self.path).path
        if not path.startswith("/api/admin/quotes/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "API endpoint not found."})
            return
        if not self._is_admin_authorized():
            self._send_json(HTTPStatus.UNAUTHORIZED, {"ok": False, "error": "Unauthorized. Valid admin key required."})
            return

        ref_id = path.removeprefix("/api/admin/quotes/").strip().upper()
        data, err = self._read_json_body()
        if err or data is None:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": err})
            return

        updates: list[str] = []
        params: list[Any] = []
        if "status" in data:
            new_status = str(data["status"]).strip().lower()
            if new_status not in VALID_STATUSES:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "Invalid status value."})
                return
            updates.append("status = ?")
            params.append(new_status)
        if "admin_notes" in data:
            updates.append("admin_notes = ?")
            params.append(str(data["admin_notes"]).strip()[:2000])

        if not updates:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "No valid fields to update."})
            return

        updates.append("updated_at = ?")
        params.append(now_ist_iso())
        params.append(ref_id)

        with get_conn() as conn:
            cur = conn.execute(f"UPDATE quotes SET {', '.join(updates)} WHERE UPPER(ref_id) = ?", params)
            if cur.rowcount == 0:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": f"Quote {ref_id} not found."})
                return
            row = dict(conn.execute("SELECT * FROM quotes WHERE UPPER(ref_id) = ?", (ref_id,)).fetchone())
        self._send_json(HTTPStatus.OK, {"ok": True, "quote": row})

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        if not path.startswith("/api/admin/quotes/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "API endpoint not found."})
            return
        if not self._is_admin_authorized():
            self._send_json(HTTPStatus.UNAUTHORIZED, {"ok": False, "error": "Unauthorized. Valid admin key required."})
            return

        ref_id = path.removeprefix("/api/admin/quotes/").strip().upper()
        with get_conn() as conn:
            cur = conn.execute("DELETE FROM quotes WHERE UPPER(ref_id) = ?", (ref_id,))
            if cur.rowcount == 0:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": f"Quote {ref_id} not found."})
                return
        self._send_json(HTTPStatus.OK, {"ok": True, "deleted": ref_id})

    def _serve_static(self, req_path: str, head_only: bool = False) -> None:
        rel = "index.html" if req_path in ("", "/") else req_path.lstrip("/")
        # Prevent access to internal Python/DB/test files
        blocked_prefixes = ("data/", "tests/", "server.py", ".git", ".gitignore")
        if any(rel == b or rel.startswith(b) for b in blocked_prefixes) or rel.endswith((".py", ".db")):
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return

        try:
            target = (ROOT_DIR / rel).resolve()
            target.relative_to(ROOT_DIR)
        except (ValueError, RuntimeError):
            self.send_error(HTTPStatus.FORBIDDEN, "Access denied")
            return

        if not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return

        mime, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime or "application/octet-stream")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache" if target.suffix in (".html", ".css", ".js") else "public, max-age=3600")
        self.end_headers()
        if not head_only:
            self.wfile.write(content)


def run_server(port: int | None = None) -> None:
    init_db()
    listen_port = port or int(os.environ.get("PORT", "8765"))
    if "ZASFA_ADMIN_KEY" not in os.environ:
        print("[info] Using default ZASFA_ADMIN_KEY ('zasfa-admin-2026'). Set ZASFA_ADMIN_KEY env var in production.")
    httpd = DualStackHTTPServer(("::", listen_port), ZasfaRequestHandler)
    print(f"Zasfa Packaging Server running at http://localhost:{listen_port}/ (Admin: /admin.html)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        httpd.server_close()


if __name__ == "__main__":
    run_server()
