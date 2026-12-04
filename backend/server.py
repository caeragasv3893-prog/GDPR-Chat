"""Servidor local: HTTP para browsers e TCP para clientes de consola."""
import json
import queue
import secrets
import socket
import socketserver
import threading
import time
from dataclasses import dataclass, field
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from detection import detect_email, detect_ip, detect_phone

HOST = "0.0.0.0"
PORTA = 12340
PORTA_WEB = 8080
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
MAX_MESSAGE_BYTES = 4096
MAX_REQUEST_BYTES = 32768
SESSION_TTL = 120
MAX_CLIENTS = 100


@dataclass
class Peer:
    kind: str
    inbox: queue.Queue = field(default_factory=lambda: queue.Queue(maxsize=256))
    last_seen: float = field(default_factory=time.monotonic)
    closed: threading.Event = field(default_factory=threading.Event)


class ChatHub:
    """Uma lista de clientes e um único filtro GDPR para os dois protocolos."""

    def __init__(self):
        self.peers = {}
        self.lock = threading.Lock()

    def _remove_locked(self, token):
        peer = self.peers.pop(token, None)
        if peer is not None:
            peer.closed.set()

    def _expire_locked(self):
        now = time.monotonic()
        for token, peer in list(self.peers.items()):
            if peer.kind == "web" and now - peer.last_seen > SESSION_TTL:
                self._remove_locked(token)

    def connect(self, kind):
        with self.lock:
            self._expire_locked()
            if len(self.peers) >= MAX_CLIENTS:
                raise RuntimeError("O servidor atingiu o limite de clientes.")
            token = secrets.token_urlsafe(24)
            peer = Peer(kind)
            self.peers[token] = peer
            print(f"Cliente {kind} ligado.", flush=True)
            return token, peer

    def disconnect(self, token):
        with self.lock:
            if token in self.peers:
                print(f"Cliente {self.peers[token].kind} desligado.", flush=True)
            self._remove_locked(token)

    def count(self):
        with self.lock:
            self._expire_locked()
            return len(self.peers)

    def web_disconnect(self, token):
        with self.lock:
            peer = self.peers.get(token)
            if peer is not None and peer.kind == "web":
                self._remove_locked(token)

    def _enqueue_locked(self, token, peer, message):
        try:
            peer.inbox.put_nowait(message)
        except queue.Full:
            # Um cliente lento não pode bloquear todos os outros.
            self._remove_locked(token)

    def notice(self, token, message):
        with self.lock:
            peer = self.peers.get(token)
            if peer is not None:
                self._enqueue_locked(token, peer, message)

    def publish(self, token, message, kind):
        """Devolve (estado HTTP, erro); a mensagem só circula se for aceite."""
        if not isinstance(message, str) or not message.strip():
            return 400, "Escreve uma mensagem."
        try:
            length = len(message.encode("utf-8"))
        except UnicodeError:
            return 400, "Texto inválido."
        if length > MAX_MESSAGE_BYTES:
            return 400, "A mensagem ultrapassa 4096 bytes."
        if message == "exit" or any(ord(c) < 32 or 127 <= ord(c) <= 159 for c in message):
            return 400, "A mensagem contém caracteres não permitidos."

        motivo = ""
        if detect_email(message):
            motivo = "um e-mail"
        elif detect_phone(message):
            motivo = "um número de telefone"
        elif detect_ip(message):
            motivo = "um endereço IP"

        with self.lock:
            self._expire_locked()
            peer = self.peers.get(token)
            if peer is None or peer.kind != kind:
                return 401, "Sessão terminada. Volta a ligar-te."
            peer.last_seen = time.monotonic()
            if motivo:
                # Nunca guardar o conteúdo de uma mensagem bloqueada no log.
                print(f"Mensagem bloqueada: contém {motivo}.", flush=True)
                return 422, f"A tua mensagem foi bloqueada porque contém {motivo}."
            for other_token, other_peer in list(self.peers.items()):
                if other_token != token:
                    self._enqueue_locked(other_token, other_peer, message)
        return 200, None

    def poll(self, token):
        with self.lock:
            self._expire_locked()
            peer = self.peers.get(token)
            if peer is None or peer.kind != "web":
                return None
            peer.last_seen = time.monotonic()
            messages = []
            while True:
                try:
                    messages.append(peer.inbox.get_nowait())
                except queue.Empty:
                    break
            return {"messages": messages, "members": len(self.peers)}


class TCPHandler(socketserver.StreamRequestHandler):
    def handle(self):
        hub = self.server.hub
        try:
            token, peer = hub.connect("tcp")
        except RuntimeError as error:
            self.request.sendall((str(error) + "\n").encode("utf-8"))
            return

        def writer():
            try:
                while not peer.closed.is_set():
                    try:
                        message = peer.inbox.get(timeout=0.5)
                    except queue.Empty:
                        continue
                    self.request.sendall((message + "\n").encode("utf-8"))
            except OSError:
                pass
            finally:
                try:
                    self.request.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass

        thread = threading.Thread(target=writer, daemon=True)
        thread.start()
        try:
            while not peer.closed.is_set():
                line = self.rfile.readline(MAX_MESSAGE_BYTES + 2)
                if not line:
                    break
                if not line.endswith(b"\n") or len(line) > MAX_MESSAGE_BYTES + 2:
                    break
                message = line.decode("utf-8").rstrip("\r\n")
                if message == "exit":
                    break
                _, error = hub.publish(token, message, "tcp")
                if error:
                    hub.notice(token, error)
        except (OSError, UnicodeError):
            pass
        finally:
            hub.disconnect(token)
            try:
                self.request.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            thread.join(timeout=1)


class TCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, address, hub):
        self.hub = hub
        super().__init__(address, TCPHandler)


class WebHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def log_message(self, *_):
        # Não registar pedidos do chat, tokens ou conteúdo.
        pass

    def list_directory(self, path):
        self.send_error(404)
        return None

    def _json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            pass

    def do_POST(self):
        if self.path not in ("/api/connect", "/api/poll", "/api/send", "/api/disconnect"):
            self._json(404, {"error": "Rota desconhecida."})
            return
        origin = self.headers.get("Origin")
        if origin and (urlsplit(origin).scheme != "http" or
                       urlsplit(origin).netloc != self.headers.get("Host")):
            self._json(403, {"error": "Origem não permitida."})
            return
        if self.headers.get_content_type() != "application/json":
            self._json(415, {"error": "É necessário enviar JSON."})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_REQUEST_BYTES:
                raise ValueError()
            self.connection.settimeout(10)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError()
        except (ValueError, UnicodeError, OSError):
            self._json(400, {"error": "Pedido inválido."})
            return

        hub = self.server.hub
        if self.path == "/api/connect":
            try:
                token, _ = hub.connect("web")
            except RuntimeError as error:
                self._json(503, {"error": str(error)})
                return
            self._json(200, {"token": token, "members": hub.count()})
            return

        token = data.get("token")
        if not isinstance(token, str):
            self._json(400, {"error": "Sessão inválida."})
            return
        if self.path == "/api/disconnect":
            hub.web_disconnect(token)
            self._json(200, {"ok": True})
        elif self.path == "/api/poll":
            result = hub.poll(token)
            if result is None:
                self._json(401, {"error": "Sessão terminada. Volta a ligar-te."})
            else:
                self._json(200, result)
        else:
            status, error = hub.publish(token, data.get("text"), "web")
            self._json(status, {"error": error} if error else {"ok": True})


class WebServer(ThreadingHTTPServer):
    def __init__(self, address, hub):
        self.hub = hub
        super().__init__(address, WebHandler)


def main():
    hub = ChatHub()
    with TCPServer((HOST, PORTA), hub) as tcp, WebServer((HOST, PORTA_WEB), hub) as web:
        threading.Thread(target=tcp.serve_forever, daemon=True).start()
        print(f"Chat TCP: porta {PORTA}", flush=True)
        print(f"Site: http://localhost:{PORTA_WEB}", flush=True)
        print(f"Na rede local: http://<IP-do-servidor>:{PORTA_WEB}", flush=True)
        if not (DIST / "index.html").is_file():
            print("Frontend ainda não compilado. Executa npm run build na pasta frontend.", flush=True)
        try:
            web.serve_forever()
        except KeyboardInterrupt:
            print("\nServidor encerrado.", flush=True)
        finally:
            tcp.shutdown()


if __name__ == "__main__":
    main()
