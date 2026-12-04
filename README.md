# GDPR-Chat

Chat escolar multiutilizador com deteção de dados pessoais em Python. A interface React funciona no browser, sem Electron. O cliente de consola utiliza TCP. O servidor central distribui as mensagens entre ambos e aplica os mesmos filtros de e-mail, telefone e IP.

## Executar no Windows

A partir da raiz do repositório, no CMD:

```cmd
cd frontend
npm.cmd ci
npm.cmd run build
cd ..
py backend\server.py
```

Abre http://localhost:8080 no browser. Noutro computador da mesma rede, utiliza http://IP-DO-SERVIDOR:8080 (descobre o IPv4 com ipconfig). Mantém o servidor ligado.

Para utilizar o CMD, com Python instalado e o ficheiro backend/client.py disponível:

```cmd
py backend\client.py IP-DO-SERVIDOR 12340
```

Na mesma máquina, o IP pode ser omitido. Escreve exit para sair. Ctrl+C termina o servidor.

## Desenvolvimento

Inicia o servidor Python e, noutro terminal, executa npm.cmd run dev na pasta frontend. O Vite encaminha /api para o servidor Python.

## Testes

```cmd
py -m unittest discover -s backend
```

O site usa HTTP na porta 8080 e o cliente CMD usa TCP na porta 12340. A interface recebe novas mensagens através de consultas HTTP periódicas. Se necessário, autoriza as portas apenas na rede local privada através da firewall. Não publiques as portas na Internet: esta versão escolar não tem autenticação nem TLS. Mensagens e sessões são temporárias; reações e respostas da interface são locais e não são sincronizadas pelo protocolo de texto.
