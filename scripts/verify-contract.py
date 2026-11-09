#!/usr/bin/env python3
"""Verificacao estrutural do contrato em 07_OPENAPI_ASYNCAPI.md.

NAO e validacao normativa. Nao substitui openapi-spec-validator nem o schema
oficial do AsyncAPI 3.0.0, que seguem `not_run` (ver 37, secao 2). O que este
script prova:

  1. os dois blocos YAML fazem parse;
  2. todo `$ref: '#/...'` resolve dentro do proprio documento;
  3. coerencia de precondicao (D-02 de 36): `412`/`428` aparecem somente em
     operacao que declara `If-Match`, e `409` somente onde ha `If-Match` ou
     `Idempotency-Key`.

O item 3 e o que impede a regressao corrigida em 09/11/2026, quando as seis
operacoes declaravam em bloco respostas que cinco delas nao podiam produzir.

Uso: python -I scripts/verify-contract.py
Saida: 0 tudo coerente; 1 alguma falha, detalhada no stdout.
"""
import io
import os
import re
import sys

try:
    import yaml
except ImportError:
    print('FALHA: PyYAML nao instalado. pip install pyyaml')
    sys.exit(1)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOC = os.path.join(ROOT, '07_OPENAPI_ASYNCAPI.md')
VERBS = ('get', 'post', 'patch', 'put', 'delete')


def refs_quebrados(doc):
    ruins = []

    def walk(node):
        if isinstance(node, dict):
            for k, v in node.items():
                if k == '$ref' and isinstance(v, str) and v.startswith('#/'):
                    cur = doc
                    for parte in v[2:].split('/'):
                        if isinstance(cur, dict) and parte in cur:
                            cur = cur[parte]
                        else:
                            ruins.append(v)
                            break
                else:
                    walk(v)
        elif isinstance(node, list):
            for x in node:
                walk(x)

    walk(doc)
    return ruins


def main():
    texto = io.open(DOC, encoding='utf-8').read()
    blocos = re.findall(r'```(?:yaml|yml)\n(.*?)```', texto, re.S)
    if len(blocos) != 2:
        print(f'FALHA: esperados 2 blocos YAML, encontrados {len(blocos)}')
        return 1

    falhas = []
    openapi = None
    for bruto in blocos:
        doc = yaml.safe_load(bruto)
        nome = 'openapi' if 'openapi' in doc else ('asyncapi' if 'asyncapi' in doc else '?')
        versao = doc.get('openapi') or doc.get('asyncapi')
        ruins = refs_quebrados(doc)
        print(f'{nome} {versao}: parse OK, refs quebrados: {ruins if ruins else "nenhum"}')
        if ruins:
            falhas.append(f'{nome}: {len(ruins)} $ref quebrados')
        if nome == 'openapi':
            openapi = doc

    if openapi is None:
        print('FALHA: bloco OpenAPI nao encontrado')
        return 1

    print()
    print(f'{"operationId":26} {"If-Match":9} {"412/428":8} {"409":5} coerente')
    total = 0
    for _caminho, ops in openapi['paths'].items():
        for verbo, op in ops.items():
            if verbo not in VERBS:
                continue
            total += 1
            params = [x.get('$ref', '') for x in op.get('parameters', []) if isinstance(x, dict)]
            ifmatch = any('IfMatch' in x for x in params)
            idem = any('Idempotency' in x for x in params)
            respostas = set(op.get('responses', {}))
            prec = '412' in respostas or '428' in respostas
            c409 = '409' in respostas

            ok = (prec == ifmatch) and (not c409 or ifmatch or idem)
            if not ok:
                motivo = 'declara 412/428 sem If-Match' if prec and not ifmatch else (
                    'tem If-Match e nao declara 412/428' if ifmatch and not prec else
                    'declara 409 sem If-Match nem Idempotency-Key')
                falhas.append(f'{op["operationId"]}: {motivo}')
            marca = 'OK' if ok else 'FALHA'
            print(f'{op["operationId"]:26} {str(ifmatch):9} {str(prec):8} {str(c409):5} {marca}')

    print()
    print(f'operacoes: {total}')
    if falhas:
        print('FALHAS:')
        for f in falhas:
            print(f'  - {f}')
        return 1
    print('tudo coerente. Lembrete: validacao normativa segue not_run.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
