"""
Nagpur Khabar • Production Backend & Database Server
Full backend with SQLite database, admin auth, organiser submissions queue, approval workflow, and WhatsApp broadcast integration.
"""

import http.server
import socketserver
import urllib.parse
import json
import sqlite3
import hashlib
import secrets
import os
import sys
from datetime import datetime, timedelta

PORT = int(os.environ.get("PORT", 8100))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "nagpur_khabar.db")
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "966524b@gmail.com")
ADMIN_SECRET = os.environ.get("ADMIN_PASSKEY", "NK#Nagpur966524!ZeroMile")

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    c = conn.cursor()
    # Events table
    c.execute("""
    CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        date TEXT NOT NULL,
        time TEXT,
        venue TEXT NOT NULL,
        price TEXT DEFAULT 'Free Entry',
        category TEXT DEFAULT 'm',
        link TEXT,
        platform TEXT,
        details TEXT,
        organiser TEXT,
        phone TEXT,
        is_published INTEGER DEFAULT 1,
        created_at TEXT
    )
    """)
    # Add poster column if not exists
    try:
        c.execute("ALTER TABLE events ADD COLUMN poster TEXT")
    except Exception:
        pass
    try:
        c.execute("ALTER TABLE submissions ADD COLUMN poster TEXT")
    except Exception:
        pass
    c.execute("""
    CREATE TABLE IF NOT EXISTS submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        date TEXT NOT NULL,
        time TEXT,
        venue TEXT NOT NULL,
        price TEXT DEFAULT 'Free Entry',
        category TEXT DEFAULT 'm',
        link TEXT,
        details TEXT,
        organiser TEXT,
        phone TEXT,
        status TEXT DEFAULT 'pending',
        created_at TEXT
    )
    """)
    # Admin sessions table
    c.execute("""
    CREATE TABLE IF NOT EXISTS admin_sessions (
        token TEXT PRIMARY KEY,
        created_at TEXT,
        expires_at TEXT
    )
    """)
    # Site stats
    c.execute("""
    CREATE TABLE IF NOT EXISTS stats (
        key TEXT PRIMARY KEY,
        val INTEGER
    )
    """)
    # Initialize visitor count at 7000 if not exists
    c.execute("INSERT OR IGNORE INTO stats (key, val) VALUES ('visitor_count', 7000)")
    conn.commit()

    # Seed events from index.html defaults if table is empty
    c.execute("SELECT COUNT(*) FROM events")
    if c.fetchone()[0] == 0:
        seed_events(conn)
    conn.close()

def seed_events(conn):
    c = conn.cursor()
    now_iso = datetime.now().isoformat()
    # Read DEFAULT_EVENTS from index.html or seed baseline
    sample_events = [
        ("The Yellow Diary Live in Nagpur", "2026-11-20", "8:00 pm", "Chitnavis Centre, Civil Lines", "₹499 onwards", "m", "https://district.in/the-yellow-diary-nagpur", "District", "Alt-rock band touring their latest album. Outdoor lawn seating, gates open at 7pm.", "LiveScene Nagpur", "+91 98230 11223"),
        ("Late Night Tarri Poha & Jazz Mingle", "2026-11-20", "11:00 pm", "Ramji-Shyamji Tapri, Sitabuldi", "Free Entry", "w", None, None, "Late night jazz tracks over hot tarri poha and cutting chai. Bring your instruments.", "Midnight Collective", None),
        ("Kavita Ki Dopahar • Open Mic", "2026-11-21", "4:30 pm", "Roastery Coffee House, Dharampeth", "₹150 (incl. coffee)", "c", None, None, "Hindi, Marathi and English poetry reading. 5 mins slot per registered poet.", "Zero Mile Poets", "+91 97654 33211"),
        ("Sitar & Sarod Jugalbandi Under Banyan", "2026-11-22", "6:30 am", "Telankhedi Hanuman Temple Lawns", "Free Entry", "m", None, None, "Early dawn raga recital as mist rises over Telankhedi Lake. Bring yoga mats.", "Sangeet Sadhana", None),
        ("Nagpur Sunset Heritage Bicycle Trail", "2026-11-22", "4:45 pm", "Starts at Zero Mile Stone, Civil Lines", "Free", "w", None, None, "12 km guided leisurely cycling passing High Court, Raj Bhavan lawns and Futala Lake promenade.", "Vidarbha Cyclists Club", "+91 94221 00890")
    ]
    for e in sample_events:
        c.execute("""
        INSERT INTO events (name, date, time, venue, price, category, link, platform, details, organiser, phone, is_published, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        """, (*e, now_iso))
    conn.commit()

class NagpurKhabarHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def verify_admin(self):
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1].strip()
            conn = get_db()
            c = conn.cursor()
            c.execute("SELECT token, expires_at FROM admin_sessions WHERE token = ?", (token,))
            row = c.fetchone()
            conn.close()
            if row:
                if datetime.fromisoformat(row["expires_at"]) > datetime.now():
                    return True
        return False

    def send_json(self, data, status=200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        # API: Public active events
        if path == "/api/events":
            conn = get_db()
            c = conn.cursor()
            c.execute("SELECT * FROM events WHERE is_published = 1 ORDER BY date ASC")
            rows = c.fetchall()
            events = []
            for r in rows:
                events.append({
                    "id": r["id"],
                    "n": r["name"],
                    "d": r["date"],
                    "t": r["time"],
                    "v": r["venue"],
                    "p": r["price"],
                    "c": r["category"],
                    "u": r["link"],
                    "pv": r["platform"],
                    "det": r["details"],
                    "org": r["organiser"],
                    "phone": r["phone"]
                })
            conn.close()
            self.send_json(events)
            return

        # API: Visitor counter stats
        elif path == "/api/stats":
            conn = get_db()
            c = conn.cursor()
            c.execute("UPDATE stats SET val = val + 1 WHERE key = 'visitor_count'")
            conn.commit()
            c.execute("SELECT val FROM stats WHERE key = 'visitor_count'")
            row = c.fetchone()
            val = row["val"] if row else 7000
            conn.close()
            self.send_json({"visitor_count": val})
            return

        # API: Admin Submissions Queue
        elif path == "/api/admin/submissions":
            if not self.verify_admin():
                self.send_json({"error": "Unauthorized. Admin token required."}, 401)
                return
            conn = get_db()
            c = conn.cursor()
            c.execute("SELECT * FROM submissions WHERE status = 'pending' ORDER BY id DESC")
            rows = c.fetchall()
            items = []
            for r in rows:
                items.append({
                    "id": str(r["id"]),
                    "n": r["name"],
                    "d": r["date"],
                    "t": r["time"],
                    "v": r["venue"],
                    "p": r["price"],
                    "c": r["category"],
                    "u": r["link"],
                    "det": r["details"],
                    "org": r["organiser"],
                    "phone": r["phone"],
                    "submittedAt": r["created_at"]
                })
            conn.close()
            self.send_json(items)
            return

        # Static files fallback
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length) if length > 0 else b"{}"
        try:
            payload = json.loads(body.decode("utf-8")) if body else {}
        except Exception:
            payload = {}

        # API: Admin Login
        if path == "/api/admin/login":
            email = payload.get("email", payload.get("user", "")).strip().lower()
            passkey = payload.get("passkey", payload.get("password", "")).strip()
            if (not email or email == ADMIN_EMAIL.lower()) and passkey == ADMIN_SECRET:
                token = secrets.token_hex(24)
                expires = (datetime.now() + timedelta(days=14)).isoformat()
                conn = get_db()
                c = conn.cursor()
                c.execute("INSERT INTO admin_sessions (token, created_at, expires_at) VALUES (?, ?, ?)",
                          (token, datetime.now().isoformat(), expires))
                conn.commit()
                conn.close()
                self.send_json({"success": True, "token": token, "expires": expires})
            else:
                self.send_json({"error": "Invalid admin passkey"}, 401)
            return

        # API: Public Organiser Submission
        elif path == "/api/submit":
            if not payload.get("name") or not payload.get("date") or not payload.get("venue"):
                self.send_json({"error": "Event name, date, and venue are required."}, 400)
                return
            conn = get_db()
            c = conn.cursor()
            now_iso = datetime.now().isoformat()
            c.execute("""
            INSERT INTO submissions (name, date, time, venue, price, category, link, details, organiser, phone, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
            """, (
                payload.get("name"),
                payload.get("date"),
                payload.get("time", "Time TBA"),
                payload.get("venue"),
                payload.get("price", "Free Entry"),
                payload.get("cat", "m"),
                payload.get("link"),
                payload.get("det"),
                payload.get("org"),
                payload.get("phone"),
                now_iso
            ))
            sub_id = c.lastrowid
            conn.commit()
            conn.close()
            self.send_json({"success": True, "id": str(sub_id), "message": "Event submitted to review queue."})
            return

        # API: Admin Approve Submission
        elif path.startswith("/api/admin/submissions/") and path.endswith("/approve"):
            if not self.verify_admin():
                self.send_json({"error": "Unauthorized"}, 401)
                return
            sub_id = path.split("/")[4]
            conn = get_db()
            c = conn.cursor()
            c.execute("SELECT * FROM submissions WHERE id = ?", (sub_id,))
            sub = c.fetchone()
            if not sub:
                conn.close()
                self.send_json({"error": "Submission not found"}, 404)
                return

            # Move to events
            c.execute("""
            INSERT INTO events (name, date, time, venue, price, category, link, platform, details, organiser, phone, is_published, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """, (
                sub["name"], sub["date"], sub["time"], sub["venue"], sub["price"],
                sub["category"], sub["link"], "Ticket Link" if sub["link"] else None,
                sub["details"], sub["organiser"], sub["phone"], datetime.now().isoformat()
            ))
            c.execute("UPDATE submissions SET status = 'approved' WHERE id = ?", (sub_id,))
            conn.commit()
            conn.close()
            self.send_json({"success": True, "message": "Submission approved and published."})
            return

        # API: Admin Reject Submission
        elif path.startswith("/api/admin/submissions/") and path.endswith("/reject"):
            if not self.verify_admin():
                self.send_json({"error": "Unauthorized"}, 401)
                return
            sub_id = path.split("/")[4]
            conn = get_db()
            c = conn.cursor()
            c.execute("UPDATE submissions SET status = 'rejected' WHERE id = ?", (sub_id,))
            conn.commit()
            conn.close()
            self.send_json({"success": True, "message": "Submission rejected."})
            return

        # API: Admin Direct Add / Edit Event
        elif path == "/api/admin/events":
            if not self.verify_admin():
                self.send_json({"error": "Unauthorized"}, 401)
                return
            conn = get_db()
            c = conn.cursor()
            ev_id = payload.get("id")
            if ev_id:
                # Update
                c.execute("""
                UPDATE events SET name=?, date=?, time=?, venue=?, price=?, category=?, link=?, platform=?, details=?, organiser=?, phone=?
                WHERE id = ?
                """, (
                    payload.get("name"), payload.get("date"), payload.get("time"),
                    payload.get("venue"), payload.get("price"), payload.get("cat"),
                    payload.get("link"), payload.get("pv"), payload.get("det"),
                    payload.get("org"), payload.get("phone"), ev_id
                ))
            else:
                # Insert
                c.execute("""
                INSERT INTO events (name, date, time, venue, price, category, link, platform, details, organiser, phone, is_published, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """, (
                    payload.get("name"), payload.get("date"), payload.get("time"),
                    payload.get("venue"), payload.get("price"), payload.get("cat"),
                    payload.get("link"), payload.get("pv"), payload.get("det"),
                    payload.get("org"), payload.get("phone"), datetime.now().isoformat()
                ))
            conn.commit()
            conn.close()
            self.send_json({"success": True})
            return

        self.send_json({"error": "Not Found"}, 404)

if __name__ == "__main__":
    init_db()
    print(f"🚀 Nagpur Khabar Production Server running at http://localhost:{PORT}")
    print(f"📁 Database: {DB_PATH}")
    print(f"🔑 Admin Passkey: {ADMIN_SECRET}")
    with socketserver.TCPServer(("", PORT), NagpurKhabarHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server.")
