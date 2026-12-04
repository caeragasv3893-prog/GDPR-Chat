import socket
import threading

from detection import detect_email, detect_ip, detect_phone

HOST = "127.0.0.1"
PORTA = 12340
clientes = []
cadeado = threading.Lock()


def atender_cliente(cliente, endereco):
    print(f"Cliente ligado: {endereco}", flush=True)

    try:
        # Cada linha recebida é uma mensagem completa.
        with cliente.makefile("rb") as mensagens:
            for linha in mensagens:
                mensagem = linha.decode("utf-8").rstrip("\r\n")
                if mensagem == "exit":
                    break

                motivo = ""
                if detect_email(mensagem):
                    motivo = "um e-mail"
                elif detect_phone(mensagem):
                    motivo = "um número de telefone"
                elif detect_ip(mensagem):
                    motivo = "um endereço IP"

                if motivo:
                    print(f"Mensagem bloqueada: contém {motivo}.", flush=True)
                    aviso = f"A tua mensagem foi bloqueada porque contém {motivo}.\n"
                    with cadeado:
                        cliente.sendall(aviso.encode("utf-8"))
                    continue

                # O cadeado protege a lista e impede envios ao mesmo tempo.
                with cadeado:
                    for outro_cliente in clientes:
                        if outro_cliente != cliente:
                            try:
                                outro_cliente.sendall(linha)
                            except OSError:
                                # Esse cliente pode ter acabado de se desligar.
                                pass
    except (OSError, UnicodeError):
        print(f"Ligação interrompida: {endereco}", flush=True)
    finally:
        with cadeado:
            clientes.remove(cliente)
        cliente.close()
        print(f"Cliente desligado: {endereco}", flush=True)


# 1. Criar o socket TCP e ficar à escuta.
with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as servidor:
    servidor.bind((HOST, PORTA))
    servidor.listen()
    print(f"Servidor ligado em {HOST}:{PORTA}", flush=True)
    

    try:
        # 2. Aceitar ligações. Cada cliente fica com a sua thread.
        while True:
            cliente, endereco = servidor.accept()
            with cadeado:
                clientes.append(cliente)

            thread = threading.Thread(
                target=atender_cliente, args=(cliente, endereco), daemon=True
            )
            thread.start()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
