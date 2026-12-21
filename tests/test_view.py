import json
from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from threading import Thread

import pytest

from neuroevo_vis.cli import main
from neuroevo_vis.view import RunHandler, built_files


def test_view_arguments(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr("neuroevo_vis.view.view", lambda directory, no_browser: calls.append((directory, no_browser)))
    assert main(["view", str(tmp_path)]) == 0
    assert main(["view", str(tmp_path), "--no-browser"]) == 0
    assert calls == [(tmp_path, False), (tmp_path, True)]
    with pytest.raises(SystemExit) as error:
        main(["view"])
    assert error.value.code == 2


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
            conn.request("GET", "/test.json", headers={"Host": "example.org", "Origin": "https://kavinsky.net"})
            res = conn.getresponse()
            assert res.status == 403
            assert res.getheader("Access-Control-Allow-Origin") is None
            res.read()
        finally:
            conn.close()
            server.shutdown()
            worker.join()
