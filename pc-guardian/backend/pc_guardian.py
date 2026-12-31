#!/usr/bin/env python3
"""Local PC Guardian agent. See README.md for setup and limits."""
from __future__ import annotations

import argparse
import stat
import fnmatch
import hashlib
import heapq
import json
import os
import platform
import secrets
import shutil
import socket
import threading
from pathlib import Path
import sys

import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

try:
    import psutil
except ImportError:  # pragma: no cover
    print("psutil is required:  pip install psutil")
    sys.exit(1)

try:
    from send2trash import send2trash  # optional: move to recycle bin instead of deleting
except ImportError:  # pragma: no cover
    send2trash = None

VERSION = "1.0.0"
IS_WIN = os.name == "nt"
HERE = os.path.dirname(os.path.abspath(__file__))
HOME = Path.home().resolve()
DASHBOARD = Path(HERE).parent / "PC-Guardian.html"
WRITE_LOCK = threading.Lock()
MB = 1024 * 1024

# --------------------------------------------------------------------------- safety lists
PROTECTED_PROCS = {
    # Windows
    "system", "system idle process", "registry", "smss.exe", "csrss.exe", "wininit.exe",
    "services.exe", "lsass.exe", "svchost.exe", "winlogon.exe", "explorer.exe", "dwm.exe",
    "fontdrvhost.exe", "memcompression", "msmpeng.exe", "securityhealthservice.exe",
    "sihost.exe", "taskhostw.exe", "ctfmon.exe", "audiodg.exe", "spoolsv.exe", "wudfhost.exe",
    "runtimebroker.exe", "searchindexer.exe", "conhost.exe", "taskmgr.exe",
    # Linux / macOS
    "systemd", "init", "launchd", "kernel_task", "xorg", "gnome-shell", "dbus-daemon",
    "windowserver", "loginwindow", "finder", "sshd",
}

PROTECTED_PATH_ROOTS = []
if IS_WIN:
    for var in ("SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"):
        v = os.environ.get(var)
        if v:
            PROTECTED_PATH_ROOTS.append(os.path.normcase(os.path.abspath(v)))
else:
    PROTECTED_PATH_ROOTS += ["/bin", "/sbin", "/usr", "/etc", "/boot", "/lib", "/lib64", "/System", "/Library", "/var/lib"]

PROTECTED_FILES = {"pagefile.sys", "hiberfil.sys", "swapfile.sys", "bootmgr", "ntuser.dat"}
SKIP_SCAN_DIRS = {"$recycle.bin", "system volume information", "winsxs", "proc", "sys", "dev"}


def audit(message: str) -> None:
    print("Completed", ascii(message), flush=True)


def is_admin() -> bool:
    try:
        if IS_WIN:
            import ctypes
            return bool(ctypes.windll.shell32.IsUserAnAdmin())
        return os.geteuid() == 0
    except Exception:
        return False


def is_protected_path(path: str) -> bool:
    p = os.path.normcase(os.path.abspath(path))
    if os.path.basename(p) in PROTECTED_FILES:
        return True
    for root in PROTECTED_PATH_ROOTS:
        if p == root or p.startswith(root + os.sep):
            return True
    return False


# --------------------------------------------------------------------------- system
def system_drive() -> str:
    if IS_WIN:
        return os.environ.get("SystemDrive", "C:") + "\\"
    return "/"


def status() -> dict:
    du = shutil.disk_usage(system_drive())
    vm = psutil.virtual_memory()
    return {
        "hostname": socket.gethostname(),
        "os": f"{platform.system()} {platform.release()}",
        "drive": system_drive().rstrip("\\") or "/",
        "total": du.total,
        "used": du.used,
        "free": du.free,
        "cpu": psutil.cpu_percent(interval=0.2),
        "ramTotal": vm.total,
        "ramUsed": vm.used,
        "uptime": int(time.time() - psutil.boot_time()),
        "isAdmin": is_admin(),
    }


# --------------------------------------------------------------------------- processes
def windows_window_info():
    """Return (pids that own a visible titled window, pid of foreground window)."""
    if not IS_WIN:
        return set(), None
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    pids = set()
    proc_type = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)

    def callback(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd) and user32.GetWindowTextLengthW(hwnd) > 0:
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            pids.add(pid.value)
        return True

    user32.EnumWindows(proc_type(callback), 0)
    fg = wintypes.DWORD()
    user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), ctypes.byref(fg))
    return pids, fg.value


def proc_is_protected(name: str, pid: int, user: str) -> bool:
    own = {os.getpid(), os.getppid()}
    if not name or not user or user != psutil.Process().username() or pid in own or pid <= 4:
        return True
    if name.lower() in PROTECTED_PROCS:
        return True
    u = (user or "").lower()
    if u.startswith(("nt authority", "window manager", "font driver")):
        return True
    if not IS_WIN and u == "root":
        return True
    return False


def list_processes() -> list:
    attrs = ["pid", "name", "username", "memory_info", "create_time", "num_threads"]
    procs = list(psutil.process_iter(attrs))
    for p in procs:
        try:
            p.cpu_percent(None)  # prime counters
        except psutil.Error:
            pass
    time.sleep(0.4)
    win_pids, fg_pid = windows_window_info()
    ncpu = psutil.cpu_count() or 1
    out = []
    for p in procs:
        try:
            info = p.info
            name = info.get("name") or "?"
            user = info.get("username") or ""
            mem = info.get("memory_info")
            out.append({
                "pid": info["pid"],
                "name": name,
                "cpu": round(p.cpu_percent(None) / ncpu, 1),
                "memMB": round((mem.rss if mem else 0) / MB, 1),
                "threads": info.get("num_threads") or 0,
                "ageMin": int((time.time() - (info.get("create_time") or time.time())) / 60),
                "hasWindow": info["pid"] in win_pids,
                "foreground": info["pid"] == fg_pid,
                "protected": proc_is_protected(name, info["pid"], user),
                "user": user.split("\\")[-1],
            })
        except (psutil.Error, KeyError):
            continue
    return out


def kill_processes(processes: list, force: bool = False) -> dict:
    killed, failed, freed = [], [], 0
    for p in processes:
        pid = p.pid
        try:
            if not p.is_running():
                raise psutil.NoSuchProcess(pid)
            name = p.name()
            if proc_is_protected(name, p.pid, p.username() or ""):
                failed.append({"pid": pid, "reason": "Protected system process"})
                continue
            rss = p.memory_info().rss
            p.kill() if force else p.terminate()
            try:
                p.wait(3)
            except psutil.TimeoutExpired:
                failed.append({"pid": pid, "reason": "Still running"})
                continue
            killed.append(pid)
            freed += rss
            audit(f"KILL pid={pid} name={name}")
        except psutil.NoSuchProcess:
            failed.append({"pid": pid, "reason": "Already closed"})
        except psutil.AccessDenied:
            failed.append({"pid": pid, "reason": "Access denied"})
        except Exception as exc:  # noqa: BLE001
            failed.append({"pid": pid, "reason": str(exc)})
    return {"killed": killed, "failed": failed, "freedMB": round(freed / MB, 1)}


# --------------------------------------------------------------------------- file walking
def resolve_path(path: str | None) -> str:
    raw = path or "~"
    if not isinstance(raw, str) or len(raw) > 2048 or not raw.strip():
        raise ValueError("Invalid path")
    candidate = Path(raw)
    if candidate.parts and candidate.parts[0] == "~":
        candidate = HOME.joinpath(*candidate.parts[1:])
    if not candidate.is_absolute() and not candidate.anchor:
        candidate = HOME / candidate
    if not candidate.is_absolute() or not candidate.is_relative_to(HOME) or ".." in candidate.parts:
        raise ValueError("Choose a folder inside your home directory")
    if IS_WIN and any(":" in x or x.endswith((" ", ".")) or Path(x).is_reserved()
                      for x in candidate.relative_to(HOME).parts):
        raise ValueError("Invalid Windows path")
    if candidate.resolve(strict=True) != candidate or is_protected_path(str(candidate)):
        raise ValueError("Linked or protected path")
    return str(candidate)


def linked(entry):
    return entry.is_symlink() or (IS_WIN and os.path.isjunction(entry.path))


def walk_files(root: str, deadline: float, skip_special: bool = True):
    """Yield (path, stat) for every regular file below root, within a time budget."""
    stack = [root]
    while stack:
        if time.time() > deadline:
            return
        current = stack.pop()
        try:
            with os.scandir(current) as it:
                for entry in it:
                    try:
                        if linked(entry):
                            continue
                        if entry.is_dir(follow_symlinks=False):
                            if skip_special and entry.name.lower() in SKIP_SCAN_DIRS:
                                continue
                            stack.append(entry.path)
                        elif entry.is_file(follow_symlinks=False):
                            yield entry.path, entry.stat(follow_symlinks=False)
                    except OSError:
                        continue
        except OSError:
            continue


def dir_size(path: str, deadline: float, pattern: str | None = None):
    total, count = 0, 0
    for p, st in walk_files(path, deadline, skip_special=False):
        if pattern and not fnmatch.fnmatch(os.path.basename(p), pattern):
            continue
        total += st.st_size
        count += 1
    return total, count


def large_files(path: str, min_mb: float, limit: int, budget: float = 90.0) -> dict:
    root = resolve_path(path)
    start = time.time()
    min_size = int(min_mb * MB)
    found, scanned = [], 0
    for p, st in walk_files(root, start + budget):
        scanned += 1
        if st.st_size >= min_size:
            found.append((st.st_size, p, st.st_mtime))
    top = heapq.nlargest(limit, found)
    return {
        "files": [{"path": p, "size": s, "modified": int(m)} for s, p, m in top],
        "scanned": scanned,
        "seconds": round(time.time() - start, 1),
    }


def folder_sizes(path: str, budget: float = 60.0) -> list:
    root = resolve_path(path)
    deadline = time.time() + budget
    rows = []
    try:
        entries = list(os.scandir(root))
    except OSError as exc:
        raise ValueError(f"Cannot read {root}: {exc}")
    for e in entries:
        try:
            if linked(e):
                continue
            if e.is_dir(follow_symlinks=False):
                if e.name.lower() in SKIP_SCAN_DIRS:
                    continue
                size, count = dir_size(e.path, deadline)
                rows.append({"path": e.path, "size": size, "files": count})
            elif e.is_file(follow_symlinks=False):
                rows.append({"path": e.path, "size": e.stat().st_size, "files": 1})
        except OSError:
            continue
    rows.sort(key=lambda r: r["size"], reverse=True)
    return rows[:30]


def file_hash(path: str, partial: bool) -> str | None:
    h = hashlib.sha256()
    try:
        with open(path, "rb") as fh:
            if partial:
                h.update(fh.read(64 * 1024))
            else:
                for chunk in iter(lambda: fh.read(1024 * 1024), b""):
                    h.update(chunk)
        return h.hexdigest()
    except OSError:
        return None


def find_duplicates(path: str, min_mb: float, budget: float = 120.0) -> list:
    root = resolve_path(path)
    deadline = time.time() + budget
    min_size = max(int(min_mb * MB), 1)
    by_size: dict = {}
    for p, st in walk_files(root, deadline):
        if st.st_size >= min_size:
            by_size.setdefault(st.st_size, []).append(p)
    groups = []
    for size, paths in by_size.items():
        if len(paths) < 2 or time.time() > deadline:
            continue
        quick: dict = {}
        for p in paths:
            h = file_hash(p, True)
            if h:
                quick.setdefault(h, []).append(p)
        for candidates in quick.values():
            if len(candidates) < 2:
                continue
            full: dict = {}
            for p in candidates:
                h = file_hash(p, False)
                if h:
                    full.setdefault(h, []).append(p)
            for h, same in full.items():
                if len(same) > 1:
                    groups.append({"id": h, "size": size, "files": sorted(same)})
    groups.sort(key=lambda g: g["size"] * (len(g["files"]) - 1), reverse=True)
    return groups[:40]


def file_identity(raw):
    path = Path(resolve_path(raw))
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError("Only individual regular files can be trashed")
    return str(path), info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns


def trash(files):
    if not send2trash:
        raise ValueError("Install Send2Trash first")
    failed, freed = [], 0
    for item in files:
        path = item[0]
        try:
            if file_identity(path) != item:
                raise ValueError("File changed")
            send2trash(path)
            freed += item[3]
        except (OSError, ValueError):
            failed.append(path)
    return {"deleted": len(files) - len(failed), "freed": freed, "failed": failed}


def junk_defs() -> list:
    root = HOME / ("AppData/Local" if IS_WIN else ".cache")
    paths = [root / "Google/Chrome/User Data/Default/Cache",
             root / "Microsoft/Edge/User Data/Default/Cache"] if IS_WIN else [
             root / "google-chrome/Default/Cache", root / "chromium/Default/Cache"]
    return [dict(id="browser", label="Old browser cache", risk="low",
                 description="Up to 100 files older than 7 days per scan. Close browsers first.",
                 paths=paths)]


def cache_files():
    files = []
    deadline = time.time() + 10
    for root in junk_defs()[0]["paths"]:
        try:
            directory = resolve_path(str(root))
        except (OSError, ValueError):
            continue
        for path, st in walk_files(directory, deadline):
            if st.st_mtime < time.time() - 7 * 86400 and st.st_nlink == 1:
                files.append(file_identity(path))
                if len(files) == 100:
                    return files
    return files


def junk_scan():
    files = cache_files()
    row = junk_defs()[0]
    del row["paths"]
    return [dict(row, size=sum(f[3] for f in files), files=len(files))]


RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
HEAVY = ("steam", "discord", "teams", "onedrive", "adobe", "spotify", "zoom")


def startup_items() -> list:
    if not IS_WIN:
        return []
    import winreg

    items = []
    for scope, hive in (("user", winreg.HKEY_CURRENT_USER), ("machine", winreg.HKEY_LOCAL_MACHINE)):
        try:
            with winreg.OpenKey(hive, RUN_KEY) as key:
                i = 0
                while True:
                    try:
                        name, value, _ = winreg.EnumValue(key, i)
                    except OSError:
                        break
                    i += 1
                    impact = "High" if any(h in (name + value).lower() for h in HEAVY) else "Low"
                    items.append({"id": f"{scope}|{name}", "name": name, "command": str(value), "scope": scope, "impact": impact, "enabled": True})
        except OSError:
            continue
    return items


def confirm(action, targets):
    if not sys.stdin.isatty():
        return False
    print(action, json.dumps(targets, ensure_ascii=True, indent=2))
    code = secrets.token_hex(3)
    return input(f"Type {code} to approve or Enter to cancel: ") == code


def mutate(route, body):
    if route == "/api/clean" and body.get("ids") == ["browser"]:
        files = cache_files()
        if files and confirm("Move old cache files to Trash", [x[0] for x in files]):
            result = trash(files)
            return {"freed": result["freed"], "results": {"browser": result["freed"]}}
    elif route == "/api/delete":
        paths = body.get("paths")
        if isinstance(paths, list) and 0 < len(paths) <= 100 and all(isinstance(x, str) for x in paths):
            files = [file_identity(x) for x in paths]
            if confirm("Move to Trash", [x[0] for x in files]):
                return trash(files)
    elif route == "/api/kill":
        ids = body.get("pids")
        force = body.get("force", False)
        if (isinstance(ids, list) and 0 < len(ids) <= 30 and type(force) is bool
                and all(type(pid) is int and 4 < pid < 2**31 for pid in ids)):
            processes = [psutil.Process(pid) for pid in ids]
            if any(proc_is_protected(p.name(), p.pid, p.username()) for p in processes):
                raise ValueError("Protected process")
            if confirm("Force stop" if force else "Stop", [(p.pid, p.name()) for p in processes]):
                return kill_processes(processes, force)
    raise ValueError("Unsupported, empty or cancelled action")


class Handler(BaseHTTPRequestHandler):
    token = ""
    server_version = f"PCGuardian/{VERSION}"

    allow_changes = False
    timeout = 10

    def log_message(self, *args):
        pass

    def _send(self, code, payload):
        html = isinstance(payload, bytes)
        data = payload if html else json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8" if html else "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(data)

    def _handle(self):
        host = f"127.0.0.1:{self.server.server_port}"
        origins = self.headers.get_all("Origin", [])
        if (self.headers.get_all("Host") != [host] or
                (origins and origins != ["http://" + host]) or
                (self.command == "POST" and not origins)):
            return self._send(403, {"error": "Use the local dashboard"})
        if self.command == "GET" and self.path == "/":
            return self._send(200, self.server.dashboard)
        token = self.headers.get("X-Token", "")
        if not self.token or not token.isascii() or not secrets.compare_digest(token, self.token):
            return self._send(401, {"error": "Invalid token"})
        try:
            url = urlparse(self.path)
            route = url.path
            if self.command == "POST":
                if not self.allow_changes:
                    return self._send(403, {"error": "Read-only agent. Restart with --allow-changes for terminal approval."})
                length = int(self.headers.get("Content-Length", 0))
                if (not 0 < length <= 65536 or self.headers.get_content_type() != "application/json"
                        or self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length")) != 1):
                    raise ValueError()
                body = json.loads(self.rfile.read(length))
                if not isinstance(body, dict) or not WRITE_LOCK.acquire(False):
                    raise ValueError()
                try:
                    return self._send(200, mutate(route, body))
                finally:
                    WRITE_LOCK.release()
            q = {k: v[0] for k, v in parse_qs(url.query, max_num_fields=4).items()}
            path = q.get("path", "")
            minimum = float(q.get("min_mb", 10))
            limit = int(q.get("limit", 50))
            if not 0 < minimum <= 10000000 or not 1 <= limit <= 1000:
                raise ValueError()
            routes = {
                "/api/status": status,
                "/api/processes": list_processes,
                "/api/large-files": lambda: large_files(path, minimum, limit),
                "/api/folders": lambda: folder_sizes(path),
                "/api/duplicates": lambda: find_duplicates(path, minimum),
                "/api/junk": junk_scan,
                "/api/startup": startup_items,
                "/api/advanced": list,
            }
            if route not in routes:
                return self._send(404, {"error": "Unknown endpoint"})
            self._send(200, routes[route]())
        except (ValueError, TypeError, OSError, psutil.Error, EOFError, RuntimeError):
            self._send(400, {"error": "Invalid or cancelled request. Check home folder, permissions and agent terminal."})
        except Exception:
            self._send(500, {"error": "Agent operation failed"})

    do_GET = do_POST = _handle


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--allow-changes", action="store_true", help="Require terminal approval for each change")
    args = parser.parse_args()
    if is_admin() or sys.version_info < (3, 12):
        parser.error("Use Python 3.12+ as a regular user")
    if args.allow_changes and not sys.stdin.isatty():
        parser.error("Changes require an interactive terminal")
    Handler.allow_changes = args.allow_changes
    Handler.token = secrets.token_urlsafe(32)
    with ThreadingHTTPServer(("127.0.0.1", 8765), Handler) as server:
        server.dashboard = DASHBOARD.read_bytes()
        print("Open http://127.0.0.1:8765/ and enter this session token in Settings")
        print(Handler.token)
        print("Terminal approval enabled" if args.allow_changes else "Read-only mode")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
