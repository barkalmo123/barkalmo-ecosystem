"""HTTP clients for Barkalmo DB. Standard library only (urllib)."""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional


class BarkalmoError(Exception):
    """Raised for non-2xx responses and network failures."""

    def __init__(self, message: str, status: Optional[int] = None, code: Optional[str] = None,
                 details: Any = None, retry_after: Optional[float] = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.details = details
        self.retry_after = retry_after


def _enc(value: str) -> str:
    return urllib.parse.quote(str(value), safe="")


class _Http:
    def __init__(self, base_url: str, timeout: float = 15.0, retries: int = 2):
        if not base_url:
            raise ValueError("base_url is required")
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.retries = retries

    def _headers(self) -> Dict[str, str]:
        return {}

    def _request(self, method: str, path: str, body: Any = None, query: Optional[Dict[str, Any]] = None) -> Any:
        url = self.base_url + path
        if query:
            parts = {k: (json.dumps(v) if isinstance(v, (dict, list)) else str(v)) for k, v in query.items() if v is not None}
            if parts:
                url += "?" + urllib.parse.urlencode(parts)
        data = None if body is None else json.dumps(body).encode("utf-8")
        idempotent = method in ("GET", "PUT", "DELETE")
        attempt = 0
        while True:
            headers = {"Accept": "application/json", "X-Barkalmo-SDK": "python/0.3.0", **self._headers()}
            if data is not None:
                headers["Content-Type"] = "application/json"
            request = urllib.request.Request(url, data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    raw = response.read().decode("utf-8")
                    return json.loads(raw) if raw else {}
            except urllib.error.HTTPError as err:
                raw = err.read().decode("utf-8", "replace")
                try:
                    payload = json.loads(raw) if raw else {}
                except ValueError:
                    payload = {"error": raw}
                retry_after = err.headers.get("Retry-After")
                retry_after = float(retry_after) if retry_after else None
                # 429 is rejected before processing, so it is safe to retry for every method.
                if (err.code == 429 or (err.code == 503 and idempotent)) and attempt < self.retries:
                    time.sleep(retry_after if retry_after is not None else 0.5 * 2 ** attempt)
                    attempt += 1
                    continue
                raise BarkalmoError(payload.get("error") or "HTTP %d" % err.code, status=err.code,
                                    code=payload.get("code"), details=payload.get("details"),
                                    retry_after=retry_after) from None
            except (urllib.error.URLError, TimeoutError, ConnectionError) as err:
                if idempotent and attempt < self.retries:
                    time.sleep(0.2 * 2 ** attempt)
                    attempt += 1
                    continue
                raise BarkalmoError("Network error: %s" % err, code="NETWORK") from None


class BarkalmoClient(_Http):
    """Data-plane client authenticated with a project API key.

    Never embed a project API key in client-side/mobile code; it is a server secret.
    """

    def __init__(self, base_url: str, api_key: str, timeout: float = 15.0, retries: int = 2):
        super().__init__(base_url, timeout, retries)
        if not api_key:
            raise ValueError("api_key is required")
        self.api_key = api_key

    def _headers(self) -> Dict[str, str]:
        return {"x-api-key": self.api_key}

    def insert(self, collection: str, document: Dict[str, Any]) -> Dict[str, Any]:
        """Insert a document (include "_id" to choose the id)."""
        return self._request("POST", "/v1/%s" % _enc(collection), document)

    def get(self, collection: str, doc_id: str) -> Dict[str, Any]:
        return self._request("GET", "/v1/%s/%s" % (_enc(collection), _enc(doc_id)))

    def put(self, collection: str, doc_id: str, document: Dict[str, Any]) -> Dict[str, Any]:
        """Create or replace the document with this id."""
        return self._request("PUT", "/v1/%s/%s" % (_enc(collection), _enc(doc_id)), document)

    def delete(self, collection: str, doc_id: str) -> Dict[str, Any]:
        return self._request("DELETE", "/v1/%s/%s" % (_enc(collection), _enc(doc_id)))

    def find(self, collection: str, where: Optional[Dict[str, Any]] = None, limit: Optional[int] = None,
             offset: Optional[int] = None) -> List[Dict[str, Any]]:
        result = self._request("GET", "/v1/%s" % _enc(collection), query={"where": where, "limit": limit, "offset": offset})
        return result["data"]

    def transaction(self, operations: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Atomic batch of 1-100 {"op": "put"|"delete", "collection", "id", "document"} operations."""
        return self._request("POST", "/v1/transactions", {"operations": operations})

    def create_index(self, collection: str, field: str, unique: bool = False) -> Dict[str, Any]:
        return self._request("POST", "/v1/%s/indexes" % _enc(collection), {"field": field, "unique": unique})

    def list_indexes(self, collection: str) -> List[Dict[str, Any]]:
        return self._request("GET", "/v1/%s/indexes" % _enc(collection))["indexes"]

    def collections(self) -> List[str]:
        return self._request("GET", "/v1/collections")["collections"]

    def query(self, sql: str) -> Dict[str, Any]:
        """Run a statement of the SQL-like language."""
        return self._request("POST", "/v1/query", {"sql": sql})


class BarkalmoAccount(_Http):
    """Management client: sign in as a customer to manage projects, API keys and usage."""

    def __init__(self, base_url: str, token: Optional[str] = None, timeout: float = 15.0, retries: int = 2):
        super().__init__(base_url, timeout, retries)
        self.token = token

    def _headers(self) -> Dict[str, str]:
        return {"Authorization": "Bearer " + self.token} if self.token else {}

    def register(self, email: str, password: str, org_name: str) -> Dict[str, Any]:
        """Create the account. If the server requires email confirmation, login() raises BarkalmoError(code="EMAIL_NOT_VERIFIED")
        until confirm_email() is called with the token from the emailed link (#/confirm/<token>)."""
        return self._request("POST", "/auth/register", {"email": email, "password": password, "orgName": org_name})

    def confirm_email(self, token: str) -> Dict[str, Any]:
        return self._request("POST", "/auth/confirm", {"token": token})

    def resend_confirmation(self, email: str) -> Dict[str, Any]:
        return self._request("POST", "/auth/resend-confirmation", {"email": email})

    def forgot_password(self, email: str) -> Dict[str, Any]:
        return self._request("POST", "/auth/forgot", {"email": email})

    def reset_password(self, token: str, new_password: str) -> Dict[str, Any]:
        return self._request("POST", "/auth/reset", {"token": token, "newPassword": new_password})

    def login(self, email: str, password: str) -> Dict[str, Any]:
        result = self._request("POST", "/auth/login", {"email": email, "password": password})
        self.token = result["token"]
        return result["user"]

    def me(self) -> Dict[str, Any]:
        return self._request("GET", "/account/me")

    def projects(self) -> List[Dict[str, Any]]:
        return self._request("GET", "/account/projects")["projects"]

    def create_project(self, name: str) -> Dict[str, Any]:
        return self._request("POST", "/account/projects", {"name": name})["project"]

    def usage(self, project_id: str, days: int = 14) -> Dict[str, Any]:
        return self._request("GET", "/account/projects/%s/usage" % _enc(project_id), query={"days": days})

    def list_keys(self, project_id: str) -> List[Dict[str, Any]]:
        return self._request("GET", "/account/projects/%s/keys" % _enc(project_id))["keys"]

    def create_key(self, project_id: str, name: Optional[str] = None, scopes: Optional[List[str]] = None,
                   expires_in_days: Optional[int] = None) -> Dict[str, Any]:
        """Returns {"apiKey": ..., "key": {...}}. The raw apiKey is shown only once."""
        body: Dict[str, Any] = {"name": name, "scopes": scopes or ["read", "write"]}
        if expires_in_days is not None:
            body["expiresInDays"] = expires_in_days
        return self._request("POST", "/account/projects/%s/keys" % _enc(project_id), body)

    def revoke_key(self, key_id: str, grace_minutes: int = 0) -> Dict[str, Any]:
        return self._request("POST", "/account/keys/%s/revoke" % _enc(key_id), {"graceMinutes": grace_minutes})

    def rotate_key(self, key_id: str, grace_minutes: int = 0) -> Dict[str, Any]:
        return self._request("POST", "/account/keys/%s/rotate" % _enc(key_id), {"graceMinutes": grace_minutes})

    def query(self, project_id: str, sql: str) -> Dict[str, Any]:
        return self._request("POST", "/account/projects/%s/query" % _enc(project_id), {"sql": sql})
