import json
import socket
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import ChatHub, TCPServer, WebServer


class ChatIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.hub = ChatHub()
        self.tcp = TCPServer(("127.0.0.1", 0), self.hub)
        self.web = WebServer(("127.0.0.1", 0), self.hub)
        for server in (self.tcp, self.web):
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
        self.socket = socket.create_connection(self.tcp.server_address, timeout=3)
        self.addCleanup(self.socket.close)
        self.reader = self.socket.makefile("rb")
        self.addCleanup(self.reader.close)
        self.token = self.post("connect", {})["token"]
        deadline = time.monotonic() + 3
        while self.hub.count() != 2 and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertEqual(self.hub.count(), 2)

    def post(self, route, body):
        url = f"http://127.0.0.1:{self.web.server_port}/api/{route}"
        request = Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urlopen(request, timeout=3) as response:
            return json.load(response)

    def poll(self):
        return self.post("poll", {"token": self.token})["messages"]

    def test_browser_to_cmd_and_cmd_to_browser(self):
        self.post("send", {"token": self.token, "text": "Olá do browser"})
        self.assertEqual(self.reader.readline().decode().strip(), "Olá do browser")
        self.socket.sendall("Olá do CMD\n".encode("utf-8"))
        deadline = time.monotonic() + 3
        messages = []
        while not messages and time.monotonic() < deadline:
            messages = self.poll()
            if not messages:
                time.sleep(0.02)
        self.assertEqual(messages, ["Olá do CMD"])

    def test_blocked_messages(self):
        with self.assertRaises(HTTPError) as error:
            self.post("send", {"token": self.token, "text": "teste@example.com"})
        self.assertEqual(error.exception.code, 422)
        error.exception.close()
        self.post("send", {"token": self.token, "text": "Mensagem permitida"})
        self.assertEqual(self.reader.readline().decode().strip(), "Mensagem permitida")
        self.socket.sendall(b"teste@example.com\n")
        self.assertIn("bloqueada", self.reader.readline().decode())
        self.assertEqual(self.poll(), [])

    def test_disconnect(self):
        self.post("disconnect", {"token": self.token})
        with self.assertRaises(HTTPError) as error:
            self.poll()
        self.assertEqual(error.exception.code, 401)
        error.exception.close()


if __name__ == "__main__":
    unittest.main()
