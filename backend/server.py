import socket
import threading
import re
import time

from detection import detect_email, detect_ip, detect_phone
from web import iniciar_http, distribuir_web, contar_web

HOST = "0.0.0.0"
PORTA = 12340

clientes = []
cadeado = threading.Lock()

# Fragmentos numericos temporarios de cada cliente
fragmentos = {}
TEMPO_LIMITE = 60


def limpar_fragmentos():
    agora = time.monotonic()

    for cliente in list(fragmentos):
        if agora - fragmentos[cliente][1] > TEMPO_LIMITE:
            del fragmentos[cliente]


def detect_phone_fragmentado(cliente, mensagem):

    limpar_fragmentos()

    # Retirar espacos e separadores
    numero = re.sub(r"[\s().-]", "", mensagem)

    # Verificar se a mensagem e numerica
    if not re.fullmatch(r"\+?\d+", numero):
        fragmentos.pop(cliente, None)
        return False

    anterior, tempo = fragmentos.get(cliente, ("", 0))

    # Juntar os fragmentos numericos
    completo = anterior + numero

    # Verificar se os fragmentos formam um telefone
    if detect_phone(completo):
        return True

    # Guardar temporariamente o fragmento aceite
    fragmentos[cliente] = (
        completo[-32:],
        time.monotonic()
    )

    return False


# A mesma funcao e usada pelos clientes TCP e pelo site.
def enviar_mensagem(cliente, mensagem):

    motivo = ""

    if detect_email(mensagem):
        motivo = "um e-mail"

    elif detect_phone(mensagem):
        motivo = "um número de telefone"

    elif detect_ip(mensagem):
        motivo = "um endereço IP"

    if motivo:
        print(
            f"Mensagem bloqueada: contém {motivo}.",
            flush=True
        )

        return f"A tua mensagem foi bloqueada porque contém {motivo}."

    linha = (mensagem + "\n").encode("utf-8")

    # O cadeado protege os clientes e os fragmentos
    with cadeado:

        # Detetar numeros divididos por varias mensagens
        if detect_phone_fragmentado(cliente, mensagem):

            print(
                "Mensagem bloqueada: telefone fragmentado.",
                flush=True
            )

            return (
                "Detetado um número de telefone "
                "dividido por várias mensagens."
            )

        for outro_cliente in clientes:

            if outro_cliente != cliente:

                try:
                    outro_cliente.sendall(linha)

                except OSError:
                    pass

        distribuir_web(cliente, mensagem)


def contar_clientes():

    with cadeado:
        limpar_fragmentos()

        return len(clientes) + contar_web()


def atender_cliente(cliente, endereco):

    print(f"Cliente ligado: {endereco}", flush=True)

    try:

        # Cada linha recebida e uma mensagem completa
        with cliente.makefile("rb") as mensagens:

            for linha in mensagens:

                mensagem = linha.decode("utf-8").rstrip("\r\n")

                if mensagem == "exit":
                    break

                aviso = enviar_mensagem(cliente, mensagem)

                if aviso:

                    with cadeado:
                        cliente.sendall(
                            (aviso + "\n").encode("utf-8")
                        )

    except (OSError, UnicodeError):

        print(
            f"Ligação interrompida: {endereco}",
            flush=True
        )

    finally:

        with cadeado:
            clientes.remove(cliente)

            # Eliminar os fragmentos do cliente desligado
            fragmentos.pop(cliente, None)

        cliente.close()

        print(f"Cliente desligado: {endereco}", flush=True)


# Criar o socket TCP e ficar a escuta
with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as servidor:

    servidor.bind((HOST, PORTA))
    servidor.listen()

    print(f"Servidor ligado em {HOST}:{PORTA}", flush=True)

    # Iniciar o servidor HTTP
    iniciar_http(enviar_mensagem, contar_clientes)

    try:

        # Aceitar ligacoes
        while True:

            cliente, endereco = servidor.accept()

            with cadeado:
                clientes.append(cliente)

            thread = threading.Thread(
                target=atender_cliente,
                args=(cliente, endereco),
                daemon=True
            )

            thread.start()

    except KeyboardInterrupt:

        print("\nServidor encerrado.")