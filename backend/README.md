# Chat TCP em Python

A partir da raiz do projeto, abre um terminal para o servidor.

```powershell
python backend/server.py
```

Abre mais dois terminais e executa este comando em cada um.

```powershell
python backend/client.py
```

Escreve uma mensagem num cliente e confirma que aparece no outro. Responde pelo segundo cliente. Escreve `exit` para sair e usa Ctrl+C para parar o servidor.

O servidor escuta em `0.0.0.0:12340` e cria uma thread por cliente. O cliente tem uma thread para receber mensagens enquanto o terminal espera pelo teclado. Cada mensagem viaja como texto UTF-8 e termina com uma quebra de linha, para o recetor saber onde acaba.

Esta versão usa apenas módulos incluídos no Python.

## Site local

O ficheiro `web.py` inicia o HTTP na porta 8080, na mesma execução de `server.py`. Abre http://localhost:8080 ou, noutro PC da mesma rede, http://IP-DO-SERVIDOR:8080. Para o cliente CMD noutro PC, altera HOST em `client.py` para o IP do servidor. O filtro GDPR continua em `server.py` e `detection.py`.
