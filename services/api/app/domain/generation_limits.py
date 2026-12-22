"""Per-worker safety limits. Shared deployment budgets still belong at the provider."""

from threading import BoundedSemaphore, Lock
from time import monotonic


class WindowLimit:
    def __init__(self, seconds: int, capacity: int):
        self.seconds = seconds
        self.capacity = capacity
        self._lock = Lock()
        self._window = -1
        self._counts: dict[object, int] = {}

    def admit(self, key: object, limit: int) -> bool:
        with self._lock:
            window = int(monotonic() // self.seconds)
            if window != self._window:
                self._counts.clear()
                self._window = window
            used = self._counts.get(key, 0)
            if used >= limit or (not used and len(self._counts) >= self.capacity):
                return False
            self._counts[key] = used + 1
            return True


requests = WindowLimit(60, 10_000)
paid_attempts = WindowLimit(86_400, 1)
in_flight = BoundedSemaphore(3)
