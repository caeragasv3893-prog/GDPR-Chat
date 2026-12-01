import re 
import ipaddress
#vai detectar os limites de numeros nos IPS, de forma mais dinamica
# os comentarios foram feitos por mim, brunoSV
# deteçapo das informacoes sensiveis a usar REGEX
def detect_email(text):


    result = re.search(r"[\w.-]+@[\w.-]+\.\w+", text)

    if result != None:
        return True
    #foi encontrado tentativa de email na mensagem por isso da return de 1 que é true
    else:
        return False
    #nao foi encontrado tentativa de email na mensagem por isso da return de 0 que é false



def detect_phone(text):
    result = re.search(r"(?:\+351[\s.-]?)?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}", text)

    if result != None:
        return True
    #foi encontrado tentativa de numero de telefone na mensagem por isso da return de true
    else:
        return False
    #nao foi encontrado tentativa de numero de telefone na mensagem por isso da return de false

def detect_ip(text):

    result = re.search(r"\b(?:\d{1,3}\.){3}\d{1,3}\b", text)

    if result != None:
        return True
    #foi encontrado tentativa de ip na mensagem por isso da return de true
    else:
        return False
    #nao foi encontrado tentativa de ip na mensagem por isso da return de false