#!/usr/bin/env python3
"""whatsapp-ixc 0.6.13 - FIGURINHA nas mensagens novas do Painel do Bot (0.6.4): o WF 03 manda a figurinha antes ou depois do texto.

Uso (aplica no lugar):
  python3 scripts/v0613_figurinha.py <pasta com n8n/ e fontes/ | /opt/ixc-simulador>   (acha o JSON do WF 03, com ou sem "SIM_")
  python3 scripts/v0613_figurinha.py <arquivo .json exportado do n8n> [saida.json]      (um workflow exportado: producao ou [SIM])

O que muda (so o WF 03, ramo da escala/mensagens novas):
  Escala: Montar Resposta -> Figurinha: Buscar (Postgres, ixc.mensagens_figurinha pela resposta_chave)
                          -> Escala: Montar Envios (1 ou 2 itens na ordem: texto e/ou figurinha)
                          -> Escala: Responder (endpoint e corpo vindos do item; lotes de 1 com 800 ms, para manter a ordem)
Sem a tabela (painelbot sql/01 da 0.6.4 nao rodou) o "Figurinha: Buscar" falha em silencio e sai so o texto, como antes.
Funciona tambem na copia [SIM] (endereco fixo do simulador, credencial "Postgres SIMULADOR"): so troca o fim da URL.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from v030_mensagens_perguntas import no
from v042_vinculo_renomeado import achar, ler, gravar, W03

AQUI = os.path.dirname(os.path.abspath(__file__))
FONTE = os.path.join(AQUI, '..', 'fontes', '03_IXC_Comandos_e_Consulta_de_Escala', 'Escala_Montar_Envios.js')
BUSCAR = ("-- 0.6.13: figurinha da mensagem nova (Painel do Bot 0.6.4). Sem figurinha: nenhuma linha (alwaysOutputData = item vazio).\n"
          "SELECT ordem, replace(encode(webp, 'base64'), E'\\n', '') AS b64 FROM ixc.mensagens_figurinha WHERE chave = $1")


def aplicar(wf):
    nomes = [n['name'] for n in wf['nodes']]
    assert 'Escala: Montar Resposta' in nomes and 'Escala: Responder' in nomes, 'nao e o WF 03 (falta Escala: Montar Resposta / Escala: Responder)'
    assert 'Figurinha: Buscar' not in nomes, 'WF 03 ja esta na 0.6.13 (tem "Figurinha: Buscar")'
    mr = no(wf, 'Escala: Montar Resposta')
    assert 'resposta_chave: P0.resposta_chave' in mr['parameters']['jsCode'], 'WF 03 anterior a 0.5.0 (Montar Resposta sem resposta_chave)'
    resp = no(wf, 'Escala: Responder')
    p = resp['parameters']
    url = p['url']
    assert url.rstrip().endswith('/api/sendText'), 'Escala: Responder com URL inesperada: ' + url
    url = url.rstrip()[:-len('/api/sendText')] + '{{ $json.endpoint }}'
    p['url'] = url if url.startswith('=') else '=' + url
    assert 'JSON.stringify' in str(p.get('jsonBody', '')), 'Escala: Responder com corpo inesperado'
    p['jsonBody'] = '={{ $json.corpo }}'
    p.setdefault('options', {})['batching'] = {'batch': {'batchSize': 1, 'batchInterval': 800}}
    p['options']['timeout'] = max(int(p['options'].get('timeout') or 30000), 30000)
    # posicoes: Buscar no lugar do Responder, Montar Envios 220 depois, Responder 440 depois
    x, y = resp['position']
    resp['position'] = [x + 440, y]
    cred = no(wf, 'Escala: Buscar Dados').get('credentials')
    buscar = {'parameters': {'operation': 'executeQuery', 'query': BUSCAR, 'options': {'queryReplacement': "={{ [$('Escala: Montar Resposta').first().json.resposta_chave || '-'] }}"}},
              'name': 'Figurinha: Buscar', 'type': 'n8n-nodes-base.postgres', 'typeVersion': 2.6, 'position': [x, y],
              'alwaysOutputData': True, 'onError': 'continueRegularOutput'}
    if cred:
        buscar['credentials'] = cred
    with open(FONTE, encoding='utf-8') as f:
        envios = {'parameters': {'jsCode': f.read()}, 'name': 'Escala: Montar Envios', 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': [x + 220, y]}
    wf['nodes'] += [buscar, envios]
    c = wf['connections']
    saida = c.get('Escala: Montar Resposta', {}).get('main', [[]])
    assert [d['node'] for d in saida[0]] == ['Escala: Responder'], 'Escala: Montar Resposta nao liga so no Escala: Responder: ' + str(saida)
    c['Escala: Montar Resposta'] = {'main': [[{'node': 'Figurinha: Buscar', 'type': 'main', 'index': 0}]]}
    c['Figurinha: Buscar'] = {'main': [[{'node': 'Escala: Montar Envios', 'type': 'main', 'index': 0}]]}
    c['Escala: Montar Envios'] = {'main': [[{'node': 'Escala: Responder', 'type': 'main', 'index': 0}]]}
    return wf


def main():
    alvo = sys.argv[1]
    if os.path.isfile(alvo):
        wf = aplicar(ler(alvo))
        saida = sys.argv[2] if len(sys.argv) > 2 else alvo
        with open(saida, 'w', encoding='utf-8') as f:
            import json
            json.dump(wf, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print('  gravado:', saida)
    else:
        p3 = achar(alvo, W03)
        gravar(alvo, p3, aplicar(ler(p3)))
    print('ok -> 0.6.13 (figurinha da mensagem nova antes/depois do texto)')


if __name__ == '__main__':
    main()
