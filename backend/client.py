import socket
import threading

HOST = "127.0.0.1"
PORTA = 12340

cliente = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
cliente.connect((HOST, PORTA))

print("Ligado ao servidor!")


def receber():
    for mensagem in cliente.makefile("r", encoding="utf-8"):
        print("Chat >", mensagem.strip())


thread = threading.Thread(target=receber, daemon=True)
thread.start()

while True:
    mensagem = input("Tu > ")

    cliente.sendall((mensagem + "\n").encode("utf-8"))

    if mensagem == "exit":
        break

cliente.close()