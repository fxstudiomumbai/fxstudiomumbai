import http.client
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
import pc_guardian as g


class Safety(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve() / "home"
        self.home.mkdir()
        self.file = self.home / "sample"
        self.file.write_text("sample")
        self.enterContext(patch.object(g, "HOME", self.home))

    def test_boundaries(self):
        self.assertEqual(g.resolve_path("~"), str(self.home))
        for path in [self.home.parent, self.home / "..", self.home]:
            with self.assertRaises(ValueError):
                g.file_identity(str(path))

    def test_link(self):
        link = self.home / "link"
        try:
            link.symlink_to(self.home.parent, target_is_directory=True)
        except OSError:
            self.skipTest("Symlink creation unavailable")
        with self.assertRaises(ValueError):
            g.resolve_path(str(link))

    def test_no_permanent_fallback(self):
        with patch.object(g, "send2trash", None), self.assertRaises(ValueError):
            g.trash([g.file_identity(str(self.file))])
        self.assertTrue(self.file.exists())

    def test_replaced_file(self):
        identity = g.file_identity(str(self.file))
        self.file.write_text("different data")
        with patch.object(g, "send2trash") as send:
            self.assertEqual(g.trash([identity])["deleted"], 0)
            send.assert_not_called()

    def test_approval(self):
        with patch.object(g, "confirm", return_value=False), patch.object(g, "send2trash") as send:
            with self.assertRaises(ValueError):
                g.mutate("/api/delete", {"paths": [str(self.file)]})
            send.assert_not_called()

    def test_positive_trash(self):
        with patch.object(g, "confirm", return_value=True), patch.object(g, "send2trash") as send:
            g.mutate("/api/delete", {"paths": [str(self.file)]})
            send.assert_called_once_with(str(self.file))

    def test_protected_process(self):
        fake = Mock(pid=9200)
        fake.name.return_value = "system"
        with patch.object(g.psutil, "Process", return_value=fake), self.assertRaises(ValueError):
            g.mutate("/api/kill", {"pids": [9200]})
        fake.kill.assert_not_called()
        fake.terminate.assert_not_called()

    def test_timeout_does_not_escalate(self):
        fake = Mock(pid=9200)
        fake.wait.side_effect = g.psutil.TimeoutExpired(3)
        with patch.object(g, "proc_is_protected", return_value=False):
            g.kill_processes([fake])
        fake.terminate.assert_called_once()
        fake.kill.assert_not_called()

    def test_http(self):
        class TestHandler(g.Handler):
            token = g.secrets.token_urlsafe()
            allow_changes = False
        with g.ThreadingHTTPServer(("127.0.0.1", 0), TestHandler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                def check(code, method="GET", **headers):
                    c = http.client.HTTPConnection(*server.server_address, timeout=4)
                    c.request(method, "/api/status", headers=headers)
                    response = c.getresponse()
                    self.assertEqual(response.status, code)
                    self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
                    response.read()
                    c.close()
                auth = {"X-Token": TestHandler.token}
                check(401)
                check(403, Host="example.org", **auth)
                check(403, Origin="null", **auth)
                check(403, Origin="https://example.org", **auth)
                check(403, "POST", Origin=f"http://127.0.0.1:{server.server_port}", **auth)
                check(200, **auth)
            finally:
                server.shutdown()
