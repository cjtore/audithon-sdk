"""Audithon Python SDK — cliente oficial para la API v1."""

from .client import (
    AudithonClient,
    AudithonError,
    DEFAULT_BASE_URL,
)

__all__ = ["AudithonClient", "AudithonError", "DEFAULT_BASE_URL"]
__version__ = "0.1.1"
