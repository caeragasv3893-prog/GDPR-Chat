# GDPR-Chat

Chat multiutilizador escolar com deteção de dados pessoais em Python.

O frontend é HTML, CSS e JavaScript nativos. Não utiliza React, Electron, Node.js, npm ou qualquer processo de compilação. O servidor Python disponibiliza o site HTTP e o chat TCP, com um filtro GDPR partilhado.

## Iniciar

No CMD, a partir da raiz do projeto:

```cmd
py backend\server.py
```
## (Já nao tem ponte para frontend)
Abre http://localhost:8080 no browser. Noutro computador da mesma rede, utiliza http://IP-DO-SERVIDOR:8080 (consulta o IPv4 com ipconfig).

## Cliente CMD

Com Python instalado e o ficheiro client.py disponível, executa:

```cmd
py backend\client.py
```

Na mesma máquina, o cliente original funciona sem alterações. Noutro computador, altera apenas HOST em backend/client.py para o IPv4 do servidor. Escreve exit para sair e Ctrl+C para terminar o servidor.

## Estrutura

`backend/server.py` mantém o servidor TCP e o filtro original. `backend/web.py` serve o site e encaminha as mensagens para a mesma função de envio. `backend/client.py` e `backend/detection.py` permanecem originais.

O site recebe mensagens por consultas HTTP de 500 ms. A comunicação TCP utiliza linhas UTF-8. Se necessário, autoriza as portas 8080 e 12340 na firewall apenas para redes de confiança. Não exponhas o servidor à Internet: não dispõe de autenticação ou TLS. O histórico é temporário; reações e pré-visualizações de respostas são locais ao browser.
