# HTTP: serve o HTML, CSS e JavaScript e liga o browser ao chat TCP.
import json
import secrets
import threading
import time
from collections import deque
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

PASTA = Path(__file__).resolve().parent.parent / "frontend"
PORTA_HTTP = 8080
sessoes = {}
cadeado_web = threading.Lock()


# Cada browser tem uma fila de mensagens e um identificador temporário.
def limpar_sessoes():
    agora = time.monotonic()
    for token, sessao in list(sessoes.items()):
        if agora - sessao["tempo"] > 120:
            del sessoes[token]


def contar_web():
    with cadeado_web:
        limpar_sessoes()
        return len(sessoes)


def distribuir_web(origem, mensagem):
    with cadeado_web:
        limpar_sessoes()
        for token, sessao in sessoes.items():
            if token != origem:
                sessao["mensagens"].append(mensagem)


class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PASTA), **kwargs)

    def log_message(self, *_):
        # Não registar pedidos do chat nem dados pessoais.
        pass

    def do_GET(self):
        if urlsplit(self.path).path not in ("/", "/index.html", "/style.css", "/script.js", "/favicon.svg"):
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        if urlsplit(self.path).path not in ("/", "/index.html", "/style.css", "/script.js", "/favicon.svg"):
            self.send_error(404)
            return
        super().do_HEAD()

    def responder(self, estado, dados):
        corpo = json.dumps(dados, ensure_ascii=False).encode("utf-8")
        self.send_response(estado)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_POST(self):
        rota = self.path
        if rota not in ("/api/connect", "/api/poll", "/api/send", "/api/disconnect"):
            return self.responder(404, {"error": "Rota desconhecida."})

        # O site e a API devem ser acedidos pelo mesmo endereço.
        origem = self.headers.get("Origin")
        if origem and origem != "http://" + self.headers.get("Host", ""):
            return self.responder(403, {"error": "Origem não permitida."})
        if self.headers.get_content_type() != "application/json":
            return self.responder(415, {"error": "Pedido deve ser JSON."})
        try:
            tamanho = int(self.headers.get("Content-Length", "0"))
            if not 0 < tamanho <= 32768:
                raise ValueError()
            self.connection.settimeout(10)
            dados = json.loads(self.rfile.read(tamanho))
            if not isinstance(dados, dict):
                raise ValueError()
        except (ValueError, OSError):
            return self.responder(400, {"error": "Pedido inválido."})

        # Ligar um novo browser à conversa.
        if rota == "/api/connect":
            with cadeado_web:
                limpar_sessoes()
                if len(sessoes) >= 100:
                    token = None
                else:
                    token = secrets.token_urlsafe(24)
                    sessoes[token] = {"mensagens": deque(maxlen=256), "tempo": time.monotonic()}
            if token is None:
                return self.responder(503, {"error": "Limite de participantes atingido."})
            return self.responder(200, {"token": token, "members": self.server.contar()})

        token = dados.get("token")
        if not isinstance(token, str):
            return self.responder(400, {"error": "Sessão inválida."})

        with cadeado_web:
            limpar_sessoes()
            sessao = sessoes.get(token)
            if sessao is not None:
                sessao["tempo"] = time.monotonic()
                if rota == "/api/poll":
                    mensagens = list(sessao["mensagens"])
                    sessao["mensagens"].clear()
                elif rota == "/api/disconnect":
                    del sessoes[token]

        if sessao is None:
            return self.responder(401, {"error": "Sessão terminada. Volta a ligar-te."})
        if rota == "/api/disconnect":
            return self.responder(200, {"ok": True})
        if rota == "/api/poll":
            return self.responder(200, {"messages": mensagens, "members": self.server.contar()})

        # Enviar pelo servidor original, incluindo a deteção GDPR.
        mensagem = dados.get("text")
        if not isinstance(mensagem, str) or not mensagem.strip():
            return self.responder(400, {"error": "Escreve uma mensagem."})
        try:
            tamanho = len(mensagem.encode("utf-8"))
        except UnicodeError:
            return self.responder(400, {"error": "Texto inválido."})
        if tamanho > 4096 or mensagem == "exit" or any(ord(c) < 32 or 127 <= ord(c) <= 159 for c in mensagem):
            return self.responder(400, {"error": "Mensagem inválida ou demasiado longa."})

        aviso = self.server.enviar(token, mensagem)
        if aviso:
            return self.responder(422, {"error": aviso})
        return self.responder(200, {"ok": True})


def iniciar_http(enviar, contar):
    http = ThreadingHTTPServer(("0.0.0.0", PORTA_HTTP), Site)
    http.enviar = enviar
    http.contar = contar
    threading.Thread(target=http.serve_forever, daemon=True).start()
    print(f"Site: http://localhost:{PORTA_HTTP}", flush=True)
    return http
