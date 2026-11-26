"""Integration tests for the Python SDK. Requires a running server; configured via environment:
BARKALMO_URL, BARKALMO_API_KEY, BARKALMO_EMAIL, BARKALMO_PASSWORD, BARKALMO_PROJECT_ID."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from barkalmo import BarkalmoAccount, BarkalmoClient, BarkalmoError  # noqa: E402

URL = os.environ["BARKALMO_URL"]


class DataPlane(unittest.TestCase):
    def setUp(self):
        self.db = BarkalmoClient(URL, os.environ["BARKALMO_API_KEY"])

    def test_crud_find_index_sql_transaction(self):
        doc = self.db.insert("py_customers", {"_id": "p1", "name": "Amina", "city": "Bungoma", "age": 31})
        self.assertEqual(doc["_id"], "p1")
        self.db.put("py_customers", "p2", {"name": "Brian", "city": "Nairobi", "age": 22})
        self.assertEqual(self.db.get("py_customers", "p1")["city"], "Bungoma")
        self.assertEqual(self.db.create_index("py_customers", "city")["created"], True)
        self.assertEqual([i["field"] for i in self.db.list_indexes("py_customers")], ["city"])
        rows = self.db.find("py_customers", where={"city": "Bungoma", "age": {"$gte": 18}}, limit=10)
        self.assertEqual([r["_id"] for r in rows], ["p1"])
        res = self.db.query("SELECT name FROM py_customers WHERE city = 'Bungoma' ORDER BY name")
        self.assertEqual(res["rows"][0]["name"], "Amina")
        self.assertEqual(res["plan"]["strategy"], "index-eq")
        tx = self.db.transaction([
            {"op": "put", "collection": "py_orders", "id": "o1", "document": {"total": 5}},
            {"op": "delete", "collection": "py_customers", "id": "p2"},
        ])
        self.assertEqual(tx["operations"], 2)
        self.assertIn("py_orders", self.db.collections())
        self.assertEqual(self.db.delete("py_orders", "o1")["deleted"], True)

    def test_errors_are_typed(self):
        with self.assertRaises(BarkalmoError) as ctx:
            self.db.get("py_customers", "does-not-exist")
        self.assertEqual(ctx.exception.status, 404)
        self.assertEqual(ctx.exception.code, "NOT_FOUND")
        with self.assertRaises(BarkalmoError) as ctx:
            BarkalmoClient(URL, "bdb_live_" + "z" * 43, retries=0).collections()
        self.assertEqual(ctx.exception.status, 401)
        with self.assertRaises(BarkalmoError) as ctx:
            self.db.query("DROP EVERYTHING")
        self.assertEqual(ctx.exception.status, 400)
        with self.assertRaises(BarkalmoError) as ctx:
            BarkalmoClient("http://127.0.0.1:1", "bdb_live_" + "z" * 43, timeout=1, retries=0).collections()
        self.assertEqual(ctx.exception.code, "NETWORK")


class Management(unittest.TestCase):
    def test_key_lifecycle_and_revocation(self):
        acct = BarkalmoAccount(URL)
        acct.login(os.environ["BARKALMO_EMAIL"], os.environ["BARKALMO_PASSWORD"])
        pid = os.environ["BARKALMO_PROJECT_ID"]
        self.assertTrue(any(p["id"] == pid for p in acct.projects()))
        created = acct.create_key(pid, name="python-test", scopes=["read"])
        key = BarkalmoClient(URL, created["apiKey"])
        self.assertIsInstance(key.collections(), list)
        with self.assertRaises(BarkalmoError) as ctx:
            key.insert("py_x", {"a": 1})
        self.assertEqual(ctx.exception.status, 403)
        acct.revoke_key(created["key"]["id"])
        with self.assertRaises(BarkalmoError) as ctx:
            key.collections()
        self.assertEqual(ctx.exception.status, 401)
        self.assertGreaterEqual(acct.usage(pid)["today"]["requests"], 1)
        self.assertEqual(acct.query(pid, "SHOW COLLECTIONS")["statement"], "show_collections")


@unittest.skipUnless(os.environ.get("BARKALMO_CONFIRM_TOKEN"), "email-confirmation scenario not configured")
class EmailConfirmation(unittest.TestCase):
    def test_unconfirmed_login_is_blocked_until_confirmed(self):
        acct = BarkalmoAccount(URL)
        email, password = os.environ["BARKALMO_UNCONFIRMED_EMAIL"], os.environ["BARKALMO_UNCONFIRMED_PASSWORD"]
        with self.assertRaises(BarkalmoError) as ctx:
            acct.login(email, password)
        self.assertEqual(ctx.exception.status, 403)
        self.assertEqual(ctx.exception.code, "EMAIL_NOT_VERIFIED")
        self.assertIn("message", acct.resend_confirmation(email))
        self.assertIn("message", acct.forgot_password("nobody@example.com"))
        self.assertTrue(acct.confirm_email(os.environ["BARKALMO_CONFIRM_TOKEN"])["confirmed"])
        self.assertEqual(acct.login(email, password)["email"], email)
        with self.assertRaises(BarkalmoError) as ctx:
            acct.reset_password("not-a-real-token-at-all-0000", "another-long-password")
        self.assertEqual(ctx.exception.status, 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
