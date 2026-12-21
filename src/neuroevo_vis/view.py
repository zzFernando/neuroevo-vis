"""Serve a built run, and the viewer of the package, to the browser on the loopback interface."""

import json
import mimetypes
import re
import sys
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlencode, urlsplit

# The built viewer (web/dist built with `npm run build:package`) is package data of neuroevo_vis.
VIEWER_DIR = Path(__file__).resolve().parent / "viewer"
VIEWER_TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
                ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json",
                ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".map": "application/json"}
VIEWER_ORIGINS = {"https://kavinsky.net", "https://kavinsky-net-staging.web.app"}
LOCAL_ORIGIN = re.compile(r"http://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?")
PREVIEW_ORIGIN = re.compile(r"https://kavinsky-net-staging--pr-[0-9]+-[a-z0-9]+\.web\.app")


def allowed_origin(origin):
    return origin in VIEWER_ORIGINS or bool(LOCAL_ORIGIN.fullmatch(origin) or PREVIEW_ORIGIN.fullmatch(origin))


def viewer_url(address):
    url = urlsplit(address)
    authority = url.netloc.lower()
    if url.scheme == "https":
        authority = authority.removesuffix(":443")
    origin = f"{url.scheme}://{authority}"
    if re.search(r"[\s\x00-\x1f\x7f\\]", address) or not allowed_origin(origin) or url.port == 0:
        raise ValueError("--viewer must be an HTTPS URL on a viewer origin or an HTTP URL on localhost or 127.0.0.1")
    return url


def viewer_files(directory=None):
    """The files of the viewer bundled with the package, by URL path ("/" is its index.html).
    Raises ValueError when the installation has none, as in a development checkout."""
    directory = (VIEWER_DIR if directory is None else directory).resolve()
    if not (directory / "index.html").is_file():
        raise ValueError(f"{directory}: this installation has no bundled viewer. Install a release of "
                         "neuroevo-vis, build it in a checkout with `cd web && npm ci && npm run build:package`, "
                         "or give a hosted viewer with --viewer")
    files = {}
    for path in sorted(directory.rglob("*")):
        if path.is_symlink() or not path.is_file():
            continue
        files["/" + path.relative_to(directory).as_posix()] = path
    files["/"] = directory / "index.html"
    return files


class RunHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, files, static=(), **kwargs):
        self.files = files
        # translated paths of the viewer, served with their own content type
        self.static_paths = {str(files[p]) for p in static if p in files}
        super().__init__(*args, **kwargs)

    def end_headers(self):
        origin = self.headers.get("Origin", "")
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        host = f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host") == host and allowed_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
        super().end_headers()

    def do_OPTIONS(self):
        # Preflight of Private Network Access, which some Chromium releases send before reading
        # a loopback address from a public page; the GET request is checked as usual.
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or not allowed_origin(
                self.headers.get("Origin", "")):
            self.send_error(403)
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET")
        if self.headers.get("Access-Control-Request-Private-Network") == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def send_head(self):
        host = f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host") != host:
            self.send_error(403)
            return None
        path = self.files.get(unquote(self.path.partition("?")[0]))
        if path is None or path.is_symlink() or not path.is_file():
            self.send_error(404)
            return None
        return super().send_head()

    def guess_type(self, path):
        # The files of a run are read by the viewer as bytes or text, whatever their name; a nosniff
        # response needs the right type only for the files of the viewer itself.
        if str(path) in self.static_paths:
            return VIEWER_TYPES.get(Path(path).suffix.lower()) or mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        return "application/octet-stream"

    def translate_path(self, path):
        return str(self.files[unquote(path.partition("?")[0])])


def built_files(directory):
    candidates = []
    for path in directory.glob("*.json"):
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 16 * 1024**2:
            continue
        try:
            run = json.loads(path.read_bytes())
        except (UnicodeError, ValueError):
            continue
        metadata = run.get("run") if isinstance(run, dict) else None
        if isinstance(metadata, dict) and metadata.get("id") == path.stem and isinstance(run.get("files"), dict):
            candidates.append((path, run["files"]))
    if not candidates:
        raise ValueError(f"{directory}: no built run JSON; give the --out folder of neuroevo-vis build, "
                         "or the folder of a recorded run (run.json)")
    if len(candidates) > 1:
        raise ValueError(f"{directory}: {len(candidates)} built run JSON files; give a folder with one of them")
    path, sides = candidates[0]
    files = {f"/{path.name}": path}
    for name in sides.values():
        if isinstance(name, str) and name not in {"", ".", ".."} and "/" not in name and "\\" not in name:
            files[f"/{name}"] = directory / name
    return path.name, files


def view(directory, no_browser, viewer=None):
    """Serve the run of directory. Without viewer, the viewer of the package is served from the same
    origin, so that nothing leaves the computer; with viewer, a hosted viewer reads the run from here."""
    destination = viewer_url(viewer) if viewer is not None else None
    static = viewer_files() if viewer is None else {}
    name, files = built_files(directory.resolve())
    files = {**files, **static}
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(RunHandler, files=files, static=static)) as server:
        origin = f"http://127.0.0.1:{server.server_port}"
        source = f"{origin}/{quote(name)}"
        fragment = urlencode({"url": source})
        address = (f"{origin}/#{fragment}" if destination is None
                   else destination._replace(fragment=fragment).geturl())
        print(address, flush=True)
        if destination is None:
            print(f"Serving the viewer and {name} on 127.0.0.1:{server.server_port}. The page and the run come "
                  "from this computer and need no network access. Press Ctrl+C to stop.",
                  file=sys.stderr, flush=True)
        else:
            print(f"Serving {name} on 127.0.0.1:{server.server_port}. The hosted viewer reads the run from this "
                  "computer: if the browser asks for access to devices on the local network, allow it. "
                  "Press Ctrl+C to stop.", file=sys.stderr, flush=True)
        if not no_browser:
            webbrowser.open(address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
