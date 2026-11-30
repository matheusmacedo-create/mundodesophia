# Gera a versão do CSS que vai para o painel da Unico Pag (limite de 50.000 caracteres na loja inteira):
# tira comentários, recuos e quebras de linha. Não mexe dentro das linhas (textos e imagens ficam iguais).
# Uso: python3 scripts/min-css.py checkout/sophya.css
import re, sys
s = open(sys.argv[1], encoding="utf-8").read()
s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
linhas = [l.strip() for l in s.splitlines() if l.strip()]
s = "\n".join(linhas)
s = re.sub(r"\s*\{\n", "{", s)
s = re.sub(r";\n\}", "}", s)
s = re.sub(r"\n\}", "}", s)
s = re.sub(r";\n", ";", s)
s = re.sub(r",\n", ",", s)
sys.stdout.write(s + "\n")
