"""Database connections from backend/.env (DATABASE_URL). Never prints or logs the URL (it holds the password).

Supabase: session pooler URI (IPv4); PostGIS is in the `extensions` schema, so every connection sets
search_path=public,extensions (docs/DECISIONS.md D6).

Fix 3 (load test, 27 Nov 2026): the API's Pool is BOUNDED (`size` connections per process) and a request WAITS up to
`wait_s` for a free one instead of opening a new connection per request. A connect is tried twice (short timeout each:
on this Wi-Fi 2 in 5 new TCP connects stalled). Only `offline_after` consecutive failed connects count as "the database is
unreachable" (Data switches to the offline copy then); one slow connect is just an error for that request. A full pool or
the pooler's own client limit is "busy" (HTTP 503, try again), never "offline".

D93 (idle drops): the Supabase pooler / Wi-Fi NAT silently drops a connection that sat idle for a few minutes, so the first
requests after a quiet spell failed. Now: TCP keepalives on every connection; a pooled connection is pinged (`select 1`)
before it is handed out and replaced when it is older than `recycle_s` (5 min) or the ping fails, so that retry happens
before any statement of the request runs (a write is never re-run); and a background ping every 60 s keeps idle
connections warm (`start_keepalive`).
"""
import logging
import queue
import re
import threading
import time
from contextlib import contextmanager
from urllib.parse import urlsplit, urlunsplit

import psycopg

from .settings import Settings

log = logging.getLogger("geo_cascadia.data")


def libpq_url(url):
    if not url:
        raise RuntimeError("DATABASE_URL is not set in backend/.env")
    return re.sub(r"^postgresql\+psycopg://", "postgresql://", url)  # SQLAlchemy-style prefix -> libpq


def database_url():
    return libpq_url(Settings().database_url)


def transaction_url(url):
    """Supabase's transaction pooler: the session pooler's host on port 6543 (None when the URL is not a Supabase pooler)"""
    u = urlsplit(libpq_url(url))
    if not (u.hostname or "").endswith("pooler.supabase.com"):
        return None
    netloc = u.netloc.rsplit(":", 1)[0] if u.port else u.netloc
    return urlunsplit((u.scheme, f"{netloc}:6543", u.path, u.query, u.fragment))


PING_AFTER_S = 5.0     # a pooled connection idle longer than this is pinged before use (D93)
# TCP keepalives (libpq): probe after 30 s of silence, every 10 s, give up after 3 lost probes
KEEPALIVE = dict(keepalives=1, keepalives_idle=30, keepalives_interval=10, keepalives_count=3)


def _configure(conn):
    conn.execute("set search_path = public, extensions")
    conn.execute("set extra_float_digits = 3")   # exact round-trip floats (coordinates must equal the JSON values)
    conn.commit()


def connect(**kw):
    """Single connection (CLI tools). Errors keep only the error class: libpq messages can echo host/user."""
    try:
        conn = psycopg.connect(database_url(), connect_timeout=15, **{**KEEPALIVE, **kw})
    except psycopg.Error as e:
        raise RuntimeError(f"database connection failed ({type(e).__name__})") from None
    _configure(conn)
    return conn


class Pool:
    """A bounded connection pool: at most `size` connections; a request waits up to `wait_s` for a free one (DbBusy after
    that). `transaction=True` = Supabase's transaction pooler: no prepared statements, and the float setting is made per
    transaction (session settings do not stay with a pooled server connection)."""

    def __init__(self, url, size=4, connect_timeout=5, wait_s=10.0, connect_tries=2, offline_after=3, transaction=False,
                 recycle_s=300.0):
        self.url, self.connect_timeout, self.wait_s = libpq_url(url), connect_timeout, wait_s
        self.recycle_s = recycle_s
        self._stop = threading.Event()
        self.connect_tries, self.offline_after, self.transaction = connect_tries, offline_after, transaction
        self.size = size
        self.idle = queue.LifoQueue(maxsize=size)          # (connection, opened at monotonic)
        self.slots = threading.BoundedSemaphore(size)
        self.fails, self._lock = 0, threading.Lock()      # consecutive failed connects (any thread)
        self.on_down = None                                # Data: called once `offline_after` connects failed in a row

    @property
    def mode(self):
        return "transaction" if self.transaction else "session"

    def _new(self):
        kw = {"connect_timeout": self.connect_timeout, **KEEPALIVE}
        if self.transaction:
            kw.update(prepare_threshold=None, options="-c search_path=public,extensions")
        err = None
        for attempt in range(self.connect_tries):
            try:
                conn = psycopg.connect(self.url, **kw)
                if not self.transaction:
                    _configure(conn)
                with self._lock:
                    self.fails = 0
                return conn
            except psycopg.Error as e:
                err = e
                if busy_error(e):                         # the pooler's client limit: busy, not down
                    raise DbBusy("the database pooler is full right now") from None
                if attempt + 1 < self.connect_tries:
                    time.sleep(0.3)
        with self._lock:
            self.fails += 1
            down = self.fails >= self.offline_after
        e = DbUnavailable(type(err).__name__, reason(err, "connect"), down=down)
        if down and self.on_down:
            self.on_down(e)
        raise e

    def _alive(self, conn, born, used, force=False):
        """True when a pooled connection may be handed out: open, younger than recycle_s, and (when it sat idle longer than
        PING_AFTER_S, or force) answers `select 1`."""
        if conn.closed or conn.broken or time.monotonic() - born > self.recycle_s:
            return False
        if not force and time.monotonic() - used < PING_AFTER_S:
            return True                                    # used moments ago: it answered then
        try:
            conn.execute("select 1")
            conn.rollback()
            return True
        except psycopg.Error:
            return False

    def _checkout(self, force=False):
        """A connection checked before use: a pooled one that fails the ping (or is too old) is closed and replaced by a
        fresh connect - the one automatic retry, before any statement of the request has run."""
        while True:
            try:
                conn, born, used = self.idle.get_nowait()
            except queue.Empty:
                return self._new(), time.monotonic()
            if self._alive(conn, born, used, force):
                return conn, born
            old = time.monotonic() - born > self.recycle_s
            try:
                conn.close()
            except Exception:
                pass
            if not old:
                log.info("database: a pooled connection was dropped while idle - reconnecting before the request runs")

    @contextmanager
    def connection(self):
        if not self.slots.acquire(timeout=self.wait_s):
            raise DbBusy(f"all {self.size} database connections were busy for {self.wait_s:.0f} s")
        conn, born = None, 0.0
        try:
            reused = False                                 # D93: every handed-out connection was just checked or opened
            conn, born = self._checkout()
            if self.transaction:
                conn.execute("select set_config('extra_float_digits', '3', true)")
            ok = False
            try:
                yield conn
                conn.commit()
                ok = True
            except psycopg.OperationalError as e:
                conn.close()
                raise DbUnavailable(type(e).__name__, reason(e, "reused" if reused else "query"), stale=reused) from None
            finally:
                if not ok and not conn.closed:
                    conn.rollback()
        finally:
            if conn is not None and not conn.closed:
                try:
                    self.idle.put_nowait((conn, born, time.monotonic()))
                except queue.Full:
                    conn.close()
            self.slots.release()

    def ping_idle(self):
        """One keep-alive pass: ping every idle connection (replace old or dropped ones) and keep at least one warm.
        Takes a free slot per connection without waiting, so it never delays a request."""
        held = []
        try:
            for _ in range(max(1, self.idle.qsize())):
                if not self.slots.acquire(blocking=False):
                    break
                try:
                    held.append(self._checkout(force=True))
                except Exception as e:                      # unreachable now: the next request reports it
                    self.slots.release()
                    log.info("database keep-alive: %s", reason(e, "connect") if isinstance(e, psycopg.Error)
                             else getattr(e, "reason", type(e).__name__))
                    break
        finally:
            for conn, born in held:
                try:
                    self.idle.put_nowait((conn, born, time.monotonic()))
                except queue.Full:
                    conn.close()
                self.slots.release()

    def start_keepalive(self, every_s=60.0):
        def loop():
            while not self._stop.wait(every_s):
                try:
                    self.ping_idle()
                except Exception:
                    log.exception("database keep-alive failed")
        threading.Thread(target=loop, name="db-keepalive", daemon=True).start()

    def close(self, stop=True):
        """Close every idle connection; stop=True (shutdown) also stops the keep-alive."""
        if stop:
            self._stop.set()
        while not self.idle.empty():
            try:
                self.idle.get_nowait()[0].close()
            except Exception:
                pass


def choose_pool(settings):
    """The API's pool. DB_POOLER=auto tries the transaction pooler once (4 s); measured 27 Nov from this laptop's Wi-Fi:
    session pooler 0.4-0.8 s per connect, transaction pooler 15.6 s or a timeout, so auto keeps the session pooler here."""
    kw = dict(size=max(1, settings.db_pool_size), wait_s=settings.db_pool_wait_s, offline_after=max(1, settings.db_offline_after))
    want = settings.db_pooler if settings.db_pooler in ("auto", "session", "transaction") else "auto"
    turl = transaction_url(settings.database_url) if want != "session" else None
    if turl and want == "transaction":
        return Pool(turl, transaction=True, **kw)
    if turl and want == "auto":
        t0 = time.monotonic()
        try:
            psycopg.connect(turl, connect_timeout=4, prepare_threshold=None).close()
            log.info("database: transaction pooler answered in %.1f s - using it", time.monotonic() - t0)
            return Pool(turl, transaction=True, **kw)
        except psycopg.Error as e:
            log.info("database: transaction pooler not used (%s after %.1f s) - session pooler", reason(e, "connect"),
                     time.monotonic() - t0)
    return Pool(settings.database_url, **kw)


def busy_error(err):
    m = str(err).lower()
    return "max client" in m or "too many" in m or "remaining connection slots" in m


def reason(err, phase):
    """A short, secret-free cause for the log (libpq messages can echo host / user, so only keywords are kept)."""
    m = str(err).lower()
    if "timeout" in m or "timed out" in m:
        cause = "network timeout"
    elif "could not translate host" in m or "name or service not known" in m or "getaddrinfo" in m:
        cause = "DNS lookup failed (no network?)"
    elif "refused" in m or "unreachable" in m or "no route" in m:
        cause = "network refused / unreachable"
    elif busy_error(err):
        cause = "Supabase pooler connection limit"
    elif "ssl" in m or "closed" in m or "terminat" in m or "eof" in m or "reset" in m:
        cause = "the server closed the connection (Supabase pooler idle timeout)" if phase == "reused" \
            else "the server closed the connection"
    else:
        cause = "unreachable"
    where = {"connect": "while connecting", "reused": "on a reused idle connection", "query": "during a query"}[phase]
    return f"{type(err).__name__} {where}: {cause}"


class DbUnavailable(RuntimeError):
    """The database cannot be reached (paused, offline, bad URL). Message = error class only, never the URL.
    `reason` = secret-free cause for the log; `stale` = it failed on a reused idle connection (worth one quiet retry);
    `down` = this was the `offline_after`-th failed connect in a row (the database is really unreachable)."""

    def __init__(self, msg, reason_text=None, stale=False, down=False):
        super().__init__(msg)
        self.reason, self.stale, self.down = reason_text or msg, stale, down


class DbBusy(RuntimeError):
    """Every pooled connection stayed busy for the whole wait, or the pooler refused a new client: try again shortly.
    Never switches the API to offline mode."""
