# Servidor Python

O servidor disponibiliza o site HTTP (8080) e o chat TCP (12340). Ambos utilizam a mesma lista de clientes e os filtros de detection.py. Não necessita de bibliotecas Python externas.

Compila primeiro o frontend e executa server.py. Consulta o README principal para os comandos.

As mensagens TCP são linhas UTF-8. O site utiliza POST /api/connect, /api/poll, /api/send e /api/disconnect, com um token temporário de sessão. O servidor não guarda histórico nem conteúdo de mensagens bloqueadas.

O cliente de consola aceita o IP e a porta como argumentos opcionais. Por omissão liga-se a 127.0.0.1:12340.
