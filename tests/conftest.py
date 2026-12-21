import pytest


@pytest.fixture(autouse=True)
def bundled_viewer(tmp_path_factory, monkeypatch):
    """A stand-in for the built viewer, so that the tests do not need web/ built."""
    directory = tmp_path_factory.mktemp("viewer")
    (directory / "assets").mkdir()
    (directory / "index.html").write_text("<!doctype html><title>viewer</title>")
    (directory / "assets" / "app.js").write_text("export {};")
    (directory / "assets" / "app.css").write_text("body{}")
    monkeypatch.setattr("neuroevo_vis.view.VIEWER_DIR", directory)
    return directory
