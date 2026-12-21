import json
from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

import pytest

from neuroevo_vis.cli import main
from neuroevo_vis.view import RunHandler, built_files, viewer_files


def test_view_arguments(monkeypatch, tmp_path):
    calls = []
    def capture(directory, no_browser, viewer):
        calls.append((directory, no_browser, viewer))

    monkeypatch.setattr("neuroevo_vis.view.view", capture)
    (tmp_path / "test.json").write_text(json.dumps({"run": {"id": "test"}, "files": {}}))
    assert main(["view", str(tmp_path)]) == 0
    assert main(["view", str(tmp_path), "--no-browser"]) == 0
    monkeypatch.chdir(tmp_path)
    assert main(["view"]) == 0
    assert calls == [(tmp_path, False, None), (tmp_path, True, None), (Path("."), False, None)]


@pytest.mark.parametrize("viewer", [
    "https://kavinsky.net:443/neuroevo-vis",
    "https://kavinsky-net-staging.web.app/neuroevo-vis?mode=preview",
    "https://kavinsky-net-staging--pr-171-abc.web.app/neuroevo-vis",
    "http://localhost:5173/",
    "http://127.0.0.1:4173/",
])
def test_view_override(viewer, tmp_path, monkeypatch, capsys):
    (tmp_path / "test.json").write_text(json.dumps({"run": {"id": "test"}, "files": {}}))
    opened = []
    monkeypatch.setattr(ThreadingHTTPServer, "serve_forever", lambda self: None)
    monkeypatch.setattr("neuroevo_vis.view.webbrowser.open", opened.append)
    assert main(["view", str(tmp_path), "--viewer", viewer + "#old"]) == 0
    printed = capsys.readouterr().out.strip()
    assert opened == [printed]
    destination = urlsplit(printed)
    assert destination._replace(fragment="").geturl() == viewer
    [source] = parse_qs(destination.fragment)["url"]
    run_url = urlsplit(source)
    assert (run_url.scheme, run_url.hostname, run_url.path) == ("http", "127.0.0.1", "/test.json")


@pytest.mark.parametrize("viewer", [
    "",
    "file:///tmp/viewer",
    "http://kavinsky.net/neuroevo-vis",
    "https://kavinsky.net.example/neuroevo-vis",
    "https://kavinsky.net@other.example/neuroevo-vis",
    "https://user@kavinsky.net/neuroevo-vis",
    "https://kavinsky.net:8443/neuroevo-vis",
    "https://kavinsky-net-staging--other-171-abc.web.app/neuroevo-vis",
    "http://127.1:4173/",
    "http://localhost:99999/",
    "http://localhost.evil.example:5173/",
    "https://other.example\\@kavinsky.net/neuroevo-vis",
])
def test_view_rejects_unapproved_destination(viewer, tmp_path, capsys):
    assert main(["view", str(tmp_path), "--viewer", viewer]) == 1
    result = capsys.readouterr()
    assert result.out == ""
    assert result.err.startswith("error:")
    assert "no built run JSON" not in result.err


def test_view_headers_and_served_files(tmp_path):
    content = json.dumps({"run": {"id": "test"}, "files": {"weights": "test.w.bin"}})
    (tmp_path / "test.json").write_text(content)
    (tmp_path / "test.w.bin").write_bytes(b"weights")
    (tmp_path / "private.txt").write_bytes(b"private")
    name, files = built_files(tmp_path)
    assert name == "test.json"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(RunHandler, files=files)) as server:
        worker = Thread(target=server.serve_forever)
        worker.start()
        conn = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
        try:
            for origin in ("https://kavinsky.net", "https://kavinsky-net-staging.web.app",
                           "https://kavinsky-net-staging--pr-167-abc.web.app", "http://localhost:5173",
                           "http://127.0.0.1:4173", "https://kavinsky.net.example", "http://[::1]:5173"):
                conn.request("GET", "/test.json", headers={"Origin": origin})
                res = conn.getresponse()
                assert res.status == 200
                assert res.getheader("Vary") == "Origin"
                assert res.getheader("X-Content-Type-Options") == "nosniff"
                assert res.getheader("Access-Control-Allow-Origin") == (
                    None if origin.endswith(".example") or "[::1]" in origin else origin
                )
                assert res.read().decode() == content
            for path, status in (("/test.w.bin", 200), ("/private.txt", 404), ("/", 404)):
                conn.request("HEAD", path)
                res = conn.getresponse()
                assert res.status == status
                res.read()
            conn.request("OPTIONS", "/test.json", headers={
                "Origin": "https://kavinsky.net", "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Private-Network": "true"})
            res = conn.getresponse()
            assert res.status == 204
            assert res.getheader("Access-Control-Allow-Origin") == "https://kavinsky.net"
            assert res.getheader("Access-Control-Allow-Private-Network") == "true"
            assert res.getheader("Access-Control-Allow-Methods") == "GET"
            res.read()
            conn.request("OPTIONS", "/test.json", headers={"Origin": "https://kavinsky.net.example",
                                                         "Access-Control-Request-Private-Network": "true"})
            res = conn.getresponse()
            assert res.status == 403
            assert res.getheader("Access-Control-Allow-Private-Network") is None
            res.read()
            conn.request("GET", "/test.json", headers={"Host": "example.org", "Origin": "https://kavinsky.net"})
            res = conn.getresponse()
            assert res.status == 403
            assert res.getheader("Access-Control-Allow-Origin") is None
            res.read()
        finally:
            conn.close()
            server.shutdown()
            worker.join()


def test_view_serves_the_viewer_and_the_run_from_one_origin(tmp_path, monkeypatch, capsys, bundled_viewer):
    (tmp_path / "test.json").write_text(json.dumps({"run": {"id": "test"}, "files": {"weights": "test.w.bin"}}))
    (tmp_path / "test.w.bin").write_bytes(b"weights")
    opened = []
    seen = {}

    serve_forever = ThreadingHTTPServer.serve_forever

    def serve(self):
        port = self.server_port
        seen["port"] = port
        worker = Thread(target=serve_forever, args=(self,))
        worker.start()
        conn = HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            for path, status, ctype in (("/", 200, "text/html; charset=utf-8"),
                                        ("/assets/app.js", 200, "text/javascript; charset=utf-8"),
                                        ("/assets/app.css", 200, "text/css; charset=utf-8"),
                                        ("/test.json", 200, "application/octet-stream"),
                                        ("/test.w.bin", 200, "application/octet-stream"),
                                        ("/assets/missing.js", 404, None), ("/../secret", 404, None)):
                conn.request("GET", path)
                res = conn.getresponse()
                body = res.read()
                assert res.status == status, path
                if ctype:
                    assert res.getheader("Content-Type") == ctype, path
                    assert res.getheader("X-Content-Type-Options") == "nosniff"
                    assert body
            conn.request("GET", "/", headers={"Host": "example.org"})
            res = conn.getresponse()
            assert res.status == 403
            res.read()
        finally:
            conn.close()
            self.shutdown()
            worker.join()

    monkeypatch.setattr(ThreadingHTTPServer, "serve_forever", serve)
    monkeypatch.setattr("neuroevo_vis.view.webbrowser.open", opened.append)
    assert main(["view", str(tmp_path)]) == 0
    captured = capsys.readouterr()
    printed = captured.out.strip()
    origin = f"http://127.0.0.1:{seen['port']}"
    assert opened == [printed]
    assert printed.startswith(origin + "/#")
    assert parse_qs(urlsplit(printed).fragment) == {"url": [origin + "/test.json"]}
    assert "need no network access" in captured.err


def test_view_without_a_browser_prints_the_local_address(tmp_path, monkeypatch, capsys):
    (tmp_path / "test.json").write_text(json.dumps({"run": {"id": "test"}, "files": {}}))
    opened = []
    monkeypatch.setattr(ThreadingHTTPServer, "serve_forever", lambda self: None)
    monkeypatch.setattr("neuroevo_vis.view.webbrowser.open", opened.append)
    assert main(["view", str(tmp_path), "--no-browser"]) == 0
    assert opened == []
    assert urlsplit(capsys.readouterr().out.strip()).hostname == "127.0.0.1"


def test_view_hosted_viewer_notice_mentions_local_network_access(tmp_path, monkeypatch, capsys):
    (tmp_path / "test.json").write_text(json.dumps({"run": {"id": "test"}, "files": {}}))
    monkeypatch.setattr(ThreadingHTTPServer, "serve_forever", lambda self: None)
    assert main(["view", str(tmp_path), "--viewer", "https://kavinsky.net/neuroevo-vis", "--no-browser"]) == 0
    assert "local network" in capsys.readouterr().err


def test_view_without_a_bundled_viewer_says_how_to_get_one(tmp_path, monkeypatch, capsys):
    (tmp_path / "test.json").write_text(json.dumps({"run": {"id": "test"}, "files": {}}))
    monkeypatch.setattr("neuroevo_vis.view.VIEWER_DIR", tmp_path / "absent")
    assert main(["view", str(tmp_path), "--no-browser"]) == 1
    result = capsys.readouterr()
    assert result.out == ""
    assert "no bundled viewer" in result.err and "--viewer" in result.err


def test_viewer_files_skip_symlinks(bundled_viewer, tmp_path):
    (tmp_path / "outside.txt").write_text("outside")
    (bundled_viewer / "link.txt").symlink_to(tmp_path / "outside.txt")
    files = viewer_files()
    assert "/link.txt" not in files
    assert files["/"] == bundled_viewer.resolve() / "index.html"
    assert "/assets/app.js" in files
