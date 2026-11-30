"""Cliente Python para la API de Audithon (sin dependencias externas).

Autenticación: API key ``aud_...`` creada en Account Settings → CI/CD → API Keys.
Solo audita sitios propios o para los que tengas autorización expresa.
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, Iterable, List, Optional

DEFAULT_BASE_URL = "https://audithon.dev"
DEFAULT_TIMEOUT_SECONDS = 150.0


class AudithonError(Exception):
    """Error de la API (o de red/timeout) con status, code y body."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 0,
        code: Optional[str] = None,
        body: Any = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.body = body


class AudithonClient:
    """Cliente para auditorías, Quality Gate, reportes y specs de Playwright."""

    def __init__(
        self,
        api_key: str,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        if not api_key:
            raise AudithonError(
                "api_key is required. Create one in Account Settings -> CI/CD -> API Keys."
            )
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        if self.base_url.endswith("/api/v1"):
            self.base_url = self.base_url[: -len("/api/v1")]
        self.timeout = timeout

    def _request(
        self,
        path: str,
        *,
        method: str = "GET",
        body: Optional[Dict[str, Any]] = None,
        query: Optional[Dict[str, Any]] = None,
        response_type: str = "json",
    ) -> Any:
        url = f"{self.base_url}/api/v1{path if path.startswith('/') else '/' + path}"
        if query:
            params = {
                key: str(value)
                for key, value in query.items()
                if value is not None
            }
            if params:
                url = f"{url}?{urllib.parse.urlencode(params)}"

        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {
            "x-api-key": self.api_key,
            "Accept": "text/plain" if response_type == "text" else "application/json",
        }
        if data is not None:
            headers["Content-Type"] = "application/json"

        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                raw = response.read().decode("utf-8")
                status = response.status
        except urllib.error.HTTPError as error:
            raw = error.read().decode("utf-8", errors="replace")
            parsed: Any = raw
            try:
                parsed = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                parsed = raw
            message = (
                parsed.get("message") or parsed.get("error")
                if isinstance(parsed, dict)
                else f"Audithon request failed with HTTP {error.code}."
            )
            code = None
            if isinstance(parsed, dict):
                code = parsed.get("code") or parsed.get("error")
            raise AudithonError(
                str(message),
                status=error.code,
                code=code,
                body=parsed,
            ) from error
        except urllib.error.URLError as error:
            reason = getattr(error, "reason", error)
            if isinstance(reason, TimeoutError):
                raise AudithonError(
                    f"Audithon request timed out after {self.timeout}s.",
                    code="TIMEOUT",
                ) from error
            raise AudithonError(f"Audithon request failed: {reason}") from error
        except TimeoutError as error:
            raise AudithonError(
                f"Audithon request timed out after {self.timeout}s.",
                code="TIMEOUT",
            ) from error

        if response_type == "text":
            return raw
        if not raw:
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw

    def create_audit(
        self,
        url: str,
        *,
        wait_seconds: int = 90,
        mode: str = "public",
        scope_paths: Optional[Iterable[str]] = None,
        checks: Optional[List[Dict[str, Any]]] = None,
        check_ids: Optional[List[str]] = None,
        webhook_url: Optional[str] = None,
        simulation_preset: Optional[str] = None,
        **extra: Any,
    ) -> Dict[str, Any]:
        """Encola una auditoría y espera el resultado (90 s por defecto)."""
        if not url:
            raise AudithonError("create_audit requires a url.")
        body: Dict[str, Any] = {
            "url": url,
            "mode": mode,
            "waitSeconds": wait_seconds,
            # El llamador declara que el target es propio o que está autorizado.
            "authorizationConfirmed": True,
        }
        if scope_paths is not None:
            body["scopePaths"] = list(scope_paths)
        if checks is not None:
            body["checks"] = checks
        if check_ids is not None:
            body["checkIds"] = check_ids
        if webhook_url is not None:
            body["webhookUrl"] = webhook_url
        if simulation_preset is not None:
            body["simulationPreset"] = simulation_preset
        body.update(extra)
        return self._request(
            "/audits",
            method="POST",
            body=body,
            query={"wait": wait_seconds},
        )

    def get_audit(self, audit_id: str) -> Dict[str, Any]:
        return self._request(f"/audits/{urllib.parse.quote(audit_id)}")

    def wait_for_audit(
        self,
        audit_id: str,
        *,
        timeout_seconds: int = 180,
        poll_interval_seconds: float = 3.0,
    ) -> Dict[str, Any]:
        """Espera hasta que la auditoría esté ``completed`` o ``failed``."""
        deadline = time.monotonic() + timeout_seconds
        last: Optional[Dict[str, Any]] = None
        while time.monotonic() < deadline:
            last = self.get_audit(audit_id)
            if last.get("status") in ("completed", "failed"):
                return last
            time.sleep(poll_interval_seconds)
        raise AudithonError(
            f"Audit {audit_id} did not finish within {timeout_seconds}s "
            f"(last status: {last.get('status') if last else 'unknown'}).",
            code="AUDIT_TIMEOUT",
            body=last,
        )

    def evaluate_gate(
        self,
        audit_id: str,
        *,
        min_score_threshold: int = 75,
        fail_on_secret_leak: bool = True,
        fail_on_denial_of_wallet: bool = True,
        fail_on_severe_performance_regression: bool = True,
    ) -> Dict[str, Any]:
        return self._request(
            "/gates/evaluate",
            method="POST",
            body={
                "auditId": audit_id,
                "minScoreThreshold": min_score_threshold,
                "failOnSecretLeak": fail_on_secret_leak,
                "failOnDenialOfWallet": fail_on_denial_of_wallet,
                "failOnSeverePerformanceRegression": fail_on_severe_performance_regression,
            },
        )

    def get_report_markdown(self, audit_id: str) -> str:
        """Informe Markdown (requiere plan Pro)."""
        return self._request(
            f"/audits/{urllib.parse.quote(audit_id)}/report.md",
            response_type="text",
        )

    def get_playwright_tests(self, audit_id: str) -> Dict[str, Any]:
        """Spec de Playwright generada para la auditoría."""
        return self._request(f"/audits/{urllib.parse.quote(audit_id)}/tests")
