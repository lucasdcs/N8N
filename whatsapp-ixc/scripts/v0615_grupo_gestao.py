#!/usr/bin/env python3
"""whatsapp-ixc 0.6.15 — copia de cada aviso de chamado num grupo de gestao (WF 01), alem do particular do tecnico.

Pedido de 23/12/2026: os avisos continuam no particular do tecnico (aviso_privado = sim); a gestao recebe uma copia
de cada aviso num grupo especifico; nada vai para os grupos dos shoppings. "Chamado sem tecnico" (que no modo particular
nao saia para ninguem) vai so para o grupo de gestao. Intervalo entre mensagens continua 8 s.

O que muda (WF 01):
  a. Rotear: cada aviso leva o nome de quem recebe (tecnico_nome). Com aviso_grupo_gestao preenchido e
     aviso_gestao_semtec = sim, o "chamado sem tecnico" (e os re-alertas de realerta_*) vira aviso so da gestao (so_gestao).
     Anti-bloqueio: com o grupo ligado, alem de aviso_max_rodada (avisos), vale envio_max_rodada (mensagens: particular +
     copia = 2; so gestao = 1; padrao 16, cerca de 2 min a 8 s). O excedente fica registrado como ignorado, como antes.
  b. Montar Mensagem: para cada aviso sai a mensagem do particular (como hoje) e uma copia para o grupo de gestao,
     com a linha "📤 Para: *Nome*" no topo, sem @ e sem planta. Aviso so da gestao sai so no grupo.
  c. Resultado Envio: a copia e gravada em ixc.eventos com tipo 'notificacao_gestao' (o reenvio de falhas so pega
     'notificacao': copia que falhou nao e reenviada).
O modo SIMULAR manda as copias para envio_teste_para, como os outros avisos.
aviso_grupo_gestao vazio = tudo identico a versao anterior.

Parametros (ixc.parametros):
  aviso_grupo_gestao   '<id>@g.us' do grupo de gestao (o numero do bot precisa estar no grupo); vazio = desligado
  aviso_gestao_semtec  'sim' = "chamado sem tecnico" vai para o grupo de gestao; padrao 'nao'
  envio_max_rodada     maximo de mensagens por rodada com o grupo ligado; padrao 16

Aplica no lugar, sobre o WF 01 0.6.1 ou posterior (repositorio ou export do n8n). Grava so se todas as trocas derem certo:
  python3 scripts/v0615_grupo_gestao.py <arquivo .json do WF 01> [saida.json]
Teste: node scripts/check/teste24.js <WF 01 antes> <WF 01 0.6.15>
"""
import json, os, sys

MARCA = "aviso_grupo_gestao"

ROTEAR = [
    ("const PRIVADO_ = String(C.param.aviso_privado || 'sim').trim().toLowerCase() !== 'nao';",
     "const PRIVADO_ = String(C.param.aviso_privado || 'sim').trim().toLowerCase() !== 'nao';\n"
     "// 0.6.15: copia de cada aviso no grupo de gestao (aviso_grupo_gestao); 'sem tecnico' so na gestao se aviso_gestao_semtec = sim\n"
     "const GESTAO_ = String(C.param.aviso_grupo_gestao || '').trim() !== '';\n"
     "const GESTAO_SEMTEC_ = GESTAO_ && String(C.param.aviso_gestao_semtec || 'nao').trim().toLowerCase() === 'sim';"),
    ("  if (PRIVADO_) {\n    const pidP",
     "  let tecNome_ = null, soGestao_ = false;  // 0.6.15\n  if (PRIVADO_) {\n    const pidP"),
    ("    if (ev === 'SEMTEC') motivoP = 'sem técnico atribuído (avisos só no particular do técnico)';",
     "    if (ev === 'SEMTEC') { if (GESTAO_SEMTEC_) soGestao_ = true; else motivoP = 'sem técnico atribuído (avisos só no particular do técnico)'; }"),
    ("    rota = ev === 'INFRA' ? { grupo: foneI + '@c.us'",
     "    tecNome_ = ev === 'INFRA' ? 'responsável pela infra' : (tP ? tP.nome : null);\n"
     "    rota = soGestao_ ? { grupo: null, marcar: [], nome: null, shopping: loc ? loc.nome : 'Local não identificado' }\n"
     "      : ev === 'INFRA' ? { grupo: foneI + '@c.us'"),
    ("    semTec = false; folga = null;",
     "    semTec = soGestao_; folga = null;"),
    ("    ignorado: false, chamado, cliente,",
     "    ignorado: false, ...(GESTAO_ ? { so_gestao: soGestao_, tecnico_nome: tecNome_ } : {}), chamado, cliente,"),
    ("let envR_ = 0;\nfor (const o of out) {\n  if (o.json.ignorado) continue;\n  if (++envR_ > MAXR_) {\n    const j = o.json;\n"
     "    o.json = { empresa: j.empresa, id_chamado: j.id_chamado, protocolo: j.protocolo, evento: j.evento, ignorado: true, motivo: 'limite de ' + MAXR_ + ' avisos por rodada (anti-bloqueio)' };",
     "// 0.6.15: com o grupo de gestao, tambem no maximo envio_max_rodada mensagens (particular + copia = 2; so gestao = 1)\n"
     "const MAXM_ = C.param.envio_max_rodada === undefined || C.param.envio_max_rodada === '' ? 16 : +C.param.envio_max_rodada;\n"
     "let envR_ = 0, envM_ = 0;\nfor (const o of out) {\n  if (o.json.ignorado) continue;\n"
     "  const porAviso_ = !o.json.so_gestao && ++envR_ > MAXR_;\n"
     "  const porMsg_ = GESTAO_ && (envM_ += o.json.so_gestao ? 1 : 2) > MAXM_;\n"
     "  if (porAviso_ || porMsg_) {\n    const j = o.json;\n"
     "    o.json = { empresa: j.empresa, id_chamado: j.id_chamado, protocolo: j.protocolo, evento: j.evento, ignorado: true, motivo: porAviso_ ? 'limite de ' + MAXR_ + ' avisos por rodada (anti-bloqueio)' : 'limite de ' + MAXM_ + ' mensagens por rodada (anti-bloqueio)' };"),
]

MONTAR = [
    ("const items = $input.all();\nconst out = [];",
     "const items = $input.all();\nconst out = [];\n"
     "// 0.6.15: copia de cada aviso no grupo de gestao (aviso_grupo_gestao vazio = desligado)\n"
     "const GJ_ = (() => { let c = $('Carregar Config').first().json.cfg; if (typeof c === 'string') c = JSON.parse(c);\n"
     "  const g = String(((c || {}).param || {}).aviso_grupo_gestao || '').trim(); return g ? (g.includes('@') ? g : g + '@g.us') : ''; })();"),
    ("  out.push({ pairedItem: { item: i }, json: { empresa: d.empresa, id_chamado: d.id_chamado, protocolo: d.chamado.protocolo, evento: d.evento, texto, grupo_jid: d.grupo_jid, mentioned: marcar, planta } });\n}\nreturn out;",
     "  if (!d.so_gestao) out.push({ pairedItem: { item: i }, json: { empresa: d.empresa, id_chamado: d.id_chamado, protocolo: d.chamado.protocolo, evento: d.evento, texto, grupo_jid: d.grupo_jid, mentioned: marcar, planta } });\n"
     "  if (GJ_) out.push({ pairedItem: { item: i }, json: { tipo: 'notificacao_gestao', empresa: d.empresa, id_chamado: d.id_chamado, protocolo: d.chamado.protocolo, evento: d.evento,\n"
     "    texto: (d.so_gestao ? '' : '📤 Para: *' + (d.tecnico_nome || (String(d.evento) === 'INFRA' ? 'responsável pela infra' : d.nome) || 'técnico') + '*\\n') + texto, grupo_jid: GJ_, mentioned: [], planta: null } });  // 0.6.15\n"
     "}\nreturn out;"),
]

RESULTADO = [
    ("VALUES (${sqlLit(d.empresa)}, 'notificacao', ${sqlLit(d.id_chamado)}",
     "VALUES (${sqlLit(d.empresa)}, ${sqlLit(d.tipo || 'notificacao')}, ${sqlLit(d.id_chamado)}"),
]


def troca(code, pares, nome):
    for velho, novo in pares:
        n = code.count(velho)
        if n != 1:
            raise SystemExit(f"PARE: trecho achado {n} vez(es) em '{nome}': {velho[:70]!r}")
        code = code.replace(velho, novo)
    return code


def aplicar(wf):
    nos = {n["name"]: n for n in wf["nodes"]}
    for k in ("Rotear", "Montar Mensagem", "Resultado Envio"):
        if k not in nos:
            raise SystemExit(f"PARE: no '{k}' nao encontrado (isto e o WF 01?)")
    if MARCA in nos["Rotear"]["parameters"]["jsCode"]:
        raise SystemExit("PARE: a 0.6.15 ja esta aplicada")
    for k, pares in (("Rotear", ROTEAR), ("Montar Mensagem", MONTAR), ("Resultado Envio", RESULTADO)):
        p = nos[k]["parameters"]; p["jsCode"] = troca(p["jsCode"], pares, k)
    return wf


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    ent = sys.argv[1]; sai = sys.argv[2] if len(sys.argv) > 2 else ent
    txt = open(ent, encoding="utf-8").read()
    ind = 1 if txt.startswith('{\n "') else 2   # repositorio grava com indent 1; export do n8n com 2
    d = json.loads(txt)
    lista = isinstance(d, list)
    wf = aplicar(d[0] if lista else d)
    with open(sai, "w", encoding="utf-8") as f:
        json.dump(wf, f, ensure_ascii=False, indent=ind)
        f.write("\n")
    # no repositorio: regrava as fontes dos nos alterados (scripts/v042 extrair_fontes), se existir
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(sai)))
    if os.path.isdir(os.path.join(raiz, "fontes")):
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from v042_vinculo_renomeado import extrair_fontes
        extrair_fontes(wf, os.path.join(raiz, "fontes", os.path.basename(sai)[:-5]), wf["name"])
    print("0.6.15 aplicada:", sai)
