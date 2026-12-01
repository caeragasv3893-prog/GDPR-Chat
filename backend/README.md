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

O servidor escuta em `127.0.0.1:12340` e cria uma thread por cliente. O cliente tem uma thread para receber mensagens enquanto o terminal espera pelo teclado. Cada mensagem viaja como texto UTF-8 e termina com uma quebra de linha, para o recetor saber onde acaba.

Esta versão usa apenas módulos incluídos no Python.
