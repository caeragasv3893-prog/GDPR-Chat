import argparse
import socket
import threading

parser = argparse.ArgumentParser(description="Cliente de consola GDPR-Chat")
parser.add_argument("host", nargs="?", default="127.0.0.1", help="IP do servidor")
parser.add_argument("porta", nargs="?", type=int, default=12340, help="Porta TCP")
args = parser.parse_args()
HOST = args.host
PORTA = args.porta


def receber_mensagens(cliente):
    try:
        with cliente.makefile("r", encoding="utf-8") as mensagens:
            for mensagem in mensagens:
                print("\nChat >", mensagem, end="", flush=True)
    except OSError:
        print("A ligação foi interrompida.")


try:
    # 1. Criar o socket TCP e ligar ao servidor.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as cliente:
        cliente.connect((HOST, PORTA))
        print("\nLigado ao servidor. Escreve exit para sair.\n", flush=True)

        # 2. Receber mensagens enquanto o utilizador escreve.
        thread = threading.Thread(
            target=receber_mensagens, args=(cliente,), daemon=True
        )
        thread.start()

        # 3. Enviar uma linha de texto de cada vez.
        while thread.is_alive():
            mensagem = input("Tu   > ")
            if not thread.is_alive():
                break
            cliente.sendall((mensagem + "\n").encode("utf-8"))
            if mensagem == "exit":
                break
except (EOFError, KeyboardInterrupt):
    print("\nCliente encerrado.")
except OSError as erro:
    print(f"Erro de ligação: {erro}")
