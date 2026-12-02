"""Automated tests for Zasfa Packaging backend API and SQLite persistence."""

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402


class ZasfaBackendTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls._tmpdir.name) / "test_zasfa.db"
        os.environ["ZASFA_DB_PATH"] = str(cls.db_path)
        os.environ["ZASFA_ADMIN_KEY"] = "test-secret-key"
        server.init_db(cls.db_path)

        cls.httpd = server.DualStackHTTPServer(("::1", 0), server.ZasfaRequestHandler)
        cls.port = cls.httpd.server_address[1]
        cls.base_url = f"http://[::1]:{cls.port}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls._tmpdir.cleanup()

    def _req(self, path: str, method: str = "GET", body: dict | None = None, headers: dict | None = None):
        req_headers = dict(headers or {})
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            req_headers["Content-Type"] = "application/json"
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, raw
        except urllib.error.HTTPError as err:
            return err.code, err.read().decode("utf-8")

    def test_01_health(self) -> None:
        status, raw = self._req("/api/health")
        self.assertEqual(status, 200)
        data = json.loads(raw)
        self.assertTrue(data["ok"])
        self.assertEqual(data["db"], "connected")

    def test_02_estimate_matches_spec(self) -> None:
        status, raw = self._req(
            "/api/estimate",
            method="POST",
            body={
                "category": "mailer",
                "stock": "eflute",
                "length": 260,
                "width": 180,
                "height": 75,
                "print": "4c",
                "finish": "aqueous",
                "quantity": 10000,
                "save": True,
            },
        )
        self.assertEqual(status, 200)
        est = json.loads(raw)["estimate"]
        self.assertEqual(est["flatW"], 896)
        self.assertEqual(est["flatH"], 479)
        self.assertAlmostEqual(est["unitLow"], 45.20, places=2)
        self.assertAlmostEqual(est["unitHigh"], 53.06, places=2)

    def test_03_quote_lifecycle_and_admin_auth(self) -> None:
        # Invalid email rejected
        status, _ = self._req(
            "/api/quotes",
            method="POST",
            body={"name": "Aarav", "company": "Test Co", "phone": "+91 9811100000", "email": "bad-email"},
        )
        self.assertEqual(status, 400)

        # Valid quote created & persisted
        status, raw = self._req(
            "/api/quotes",
            method="POST",
            body={
                "name": "Aarav Sharma",
                "company": "Aravalli Foods Pvt. Ltd.",
                "phone": "+91 98111 22334",
                "email": "aarav@aravallifoods.in",
                "spec": "200x120x60 mm mono cartons",
                "category": "carton",
                "dimensions": "200 × 120 × 60 mm",
                "quantity": 5000,
                "estimatedRate": "₹18.89 – ₹22.18 / unit",
            },
        )
        self.assertEqual(status, 201)
        created = json.loads(raw)["quote"]
        ref_id = created["ref_id"]
        self.assertTrue(ref_id.startswith("ZF-"))
        self.assertEqual(created["status"], "new")

        # Public tracker lookup
        status, raw = self._req(f"/api/quotes/track?ref={ref_id}")
        self.assertEqual(status, 200)
        tracked = json.loads(raw)["quote"]
        self.assertEqual(tracked["company"], "Aravalli Foods Pvt. Ltd.")
        self.assertEqual(tracked["status"], "new")

        # Admin endpoint rejects missing/wrong key
        status, _ = self._req("/api/admin/quotes")
        self.assertEqual(status, 401)
        status, _ = self._req("/api/admin/quotes", headers={"X-Admin-Key": "wrong"})
        self.assertEqual(status, 401)

        # Admin list & PATCH update
        status, raw = self._req("/api/admin/quotes", headers={"X-Admin-Key": "test-secret-key"})
        self.assertEqual(status, 200)
        admin_data = json.loads(raw)
        self.assertEqual(admin_data["counts"]["total"], 1)

        status, raw = self._req(
            f"/api/admin/quotes/{ref_id}",
            method="PATCH",
            headers={"X-Admin-Key": "test-secret-key"},
            body={"status": "quoted", "admin_notes": "Sent PDF quote at Rs 19.50/unit"},
        )
        self.assertEqual(status, 200)
        updated = json.loads(raw)["quote"]
        self.assertEqual(updated["status"], "quoted")
        self.assertEqual(updated["admin_notes"], "Sent PDF quote at Rs 19.50/unit")

        # CSV export
        status, csv_text = self._req("/api/admin/quotes/export.csv", headers={"X-Admin-Key": "test-secret-key"})
        self.assertEqual(status, 200)
        self.assertIn(ref_id, csv_text)
        self.assertIn("Aravalli Foods Pvt. Ltd.", csv_text)

        # Blocked internal file access
        status, _ = self._req("/server.py")
        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
