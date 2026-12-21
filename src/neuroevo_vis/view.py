"""Serve files from a built run to the browser on the loopback interface."""

import json
import re
import sys
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, unquote, urlencode, urlsplit

from neuroevo_vis import __version__

PRODUCTION = "https://kavinsky.net/population-field"
STAGING = "https://kavinsky-net-staging.web.app/population-field"


def default_viewer(version):
    """A release candidate or a development build matches the viewer on staging, not production."""
    return STAGING if re.search(r"(rc|\.dev)[0-9]+", version) else PRODUCTION


VIEWER = default_viewer(__version__)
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


class RunHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, files, **kwargs):
        self.files = files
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


def view(directory, no_browser, viewer=VIEWER):
    destination = viewer_url(viewer)
    name, files = built_files(directory.resolve())
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(RunHandler, files=files)) as server:
        source = f"http://127.0.0.1:{server.server_port}/{quote(name)}"
        address = destination._replace(fragment=urlencode({"url": source})).geturl()
        print(address, flush=True)
        print(f"Serving {name} on 127.0.0.1:{server.server_port}. The browser reads the run from this "
              "computer: if it asks for access to devices on the local network, allow it. Press Ctrl+C to stop.",
              file=sys.stderr, flush=True)
        if not no_browser:
            webbrowser.open(address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
