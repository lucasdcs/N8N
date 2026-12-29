#!/usr/bin/env python3
"""whatsapp-ixc 0.6.17: shopping com tipo "escala (equipe)" (Painel do Bot) nao usa a planilha ESCALAS.

Antes, "escala" era tratado igual a "12x36": se a planilha (ixc.escala_dia) tivesse o dia, ela ganhava da equipe.
Agora:
  - 12x36: planilha, senao a equipe (igual a antes);
  - escala (equipe): so a equipe cadastrada no shopping (escala_base.tecnicos), nunca a planilha;
  - fixo: tecnico padrao, senao a equipe (igual a antes).

O que muda em cada workflow (so trocas de texto, conferidas; nada mais e tocado):
  WF 03 (Comandos ixc e consulta de escala)
    - "Escala: Buscar Dados" e "IXC Cmd: Carregar": a escala do dia nao traz os shoppings "escala";
    - "Escala: Montar Resposta" e "IXC Cmd: Interpretar": quemNoDia() responde a equipe nos shoppings "escala";
    - "Escala: Montar Resposta": contato de setor que segue a escala de um shopping "escala" esta de plantao
      quando o 1o nome dele esta na equipe e o shopping tem horario no dia.
  WF 01 (Notificacoes de chamados)
    - "Carregar Config": o plantao do dia (escala_hoje) dos shoppings "escala" vem da equipe cadastrada (um nome por
      ";" da Equipe, sem o telefone), e so nos dias em que o shopping tem horario. A planilha e ignorada neles.
      O Rotear nao muda: tecnico atribuido fora da equipe -> "esta de folga hoje - plantao no <shopping>: <equipe>"
      e marca quem da equipe esta no cadastro de tecnicos, como ja acontece no 12x36 com a planilha.

Uso: python3 v0617_escala_equipe.py <workflow exportado.json> <saida.json>
     (aceita o export do n8n de producao ou o JSON do repositorio; para com erro se algum trecho esperado nao estiver
      la ou se o arquivo ja estiver na 0.6.17)
"""
import json
import sys

FILTRO = " AND NOT EXISTS (SELECT 1 FROM ixc.escala_base eb WHERE eb.empresa = d.empresa AND eb.id_condominio = d.id_condominio AND eb.tipo = 'escala')"
MARCA = "0.6.17"

DIA_WF03_OLD = "FROM ixc.escala_dia d WHERE d.data BETWEEN (now() AT TIME ZONE 'America/Sao_Paulo')::date AND (now() AT TIME ZONE 'America/Sao_Paulo')::date + 1)"
DIA_WF03_NEW = DIA_WF03_OLD[:-1] + FILTRO + ")"
DIA_WF01_OLD = ("'escala_hoje', (SELECT coalesce(json_agg(json_build_object('empresa', d.empresa, 'id_condominio', d.id_condominio, "
                "'tecnico', d.tecnico)), '[]'::json) FROM ixc.escala_dia d WHERE d.data = (now() AT TIME ZONE 'America/Sao_Paulo')::date)")
HOJE_SP = "(now() AT TIME ZONE 'America/Sao_Paulo')"
DIA_WF01_NEW = (
    "'escala_hoje', (SELECT coalesce(json_agg(json_build_object('empresa', x.empresa, 'id_condominio', x.id_condominio, 'tecnico', x.tecnico)), '[]'::json) FROM ("
    "SELECT d.empresa, d.id_condominio, d.tecnico FROM ixc.escala_dia d WHERE d.data = " + HOJE_SP + "::date" + FILTRO +
    " UNION ALL "  # 0.6.17: escala (equipe) = plantao da equipe do shopping nos dias com horario
    "SELECT b.empresa, b.id_condominio, regexp_replace(trim(t.nome), '\\s*\\(\\d{2}\\).*$', '') FROM ixc.escala_base b "
    "CROSS JOIN LATERAL unnest(string_to_array(coalesce(b.tecnicos, ''), ';')) AS t(nome) "
    "WHERE b.tipo = 'escala' AND trim(t.nome) <> '' AND coalesce(trim(CASE extract(dow FROM " + HOJE_SP + ")::int "
    "WHEN 0 THEN b.dom WHEN 1 THEN b.seg WHEN 2 THEN b.ter WHEN 3 THEN b.qua WHEN 4 THEN b.qui WHEN 5 THEN b.sex ELSE b.sab END), '') <> ''"
    ") x)")

QUEM_OLD = "  if (b.tipo === '12x36' || b.tipo === 'escala') {"
QUEM_NEW = ("  // 0.6.17: escala (equipe) = so a equipe do shopping, nunca a planilha ESCALAS (antes seguia a planilha como o 12x36)\n"
            "  if (b.tipo === 'escala') return b.tecnicos ? b.tecnicos.replace(/;/g, ' /') : M('escala.sem_tecnico', 'sem técnico cadastrado');\n"
            "  if (b.tipo === '12x36') {")

PLANTAO_OLD = "  const plantao = (c, iso) => ED.some("
PLANTAO_NEW = ("  // 0.6.17: escala de shopping \"escala (equipe)\": de plantao = 1o nome na equipe do shopping (o horario do dia vem de hEsc)\n"
               "  const naEquipe = c => String((EB[c.escala] || {}).tecnicos || '').split(';').some(x => norm(x).split(' ')[0] === norm(c.nome).split(' ')[0]);\n"
               "  const plantao = (c, iso) => (EB[c.escala] || {}).tipo === 'escala' ? naEquipe(c) : ED.some(")

TROCAS = {
    "03": [
        ("Escala: Buscar Dados", "query", DIA_WF03_OLD, DIA_WF03_NEW),
        ("IXC Cmd: Carregar", "query", DIA_WF03_OLD, DIA_WF03_NEW),
        ("Escala: Montar Resposta", "jsCode", QUEM_OLD, QUEM_NEW),
        ("Escala: Montar Resposta", "jsCode", PLANTAO_OLD, PLANTAO_NEW),
        ("IXC Cmd: Interpretar", "jsCode", QUEM_OLD, QUEM_NEW),
    ],
    "01": [
        ("Carregar Config", "query", DIA_WF01_OLD, DIA_WF01_NEW),
    ],
}


def qual(wf):
    nomes = {n["name"] for n in wf["nodes"]}
    if {"Escala: Montar Resposta", "IXC Cmd: Interpretar"} <= nomes:
        return "03"
    if {"Carregar Config", "Rotear"} <= nomes:
        return "01"
    return None


def aplicar(wf):
    k = qual(wf)
    if not k:
        raise SystemExit("ERRO: o arquivo não é o WF 01 (Notificações) nem o WF 03 (Comandos e consulta de escala).")
    nos = {n["name"]: n for n in wf["nodes"]}
    if any(FILTRO in str(n.get("parameters", {}).get("query", "")) for n in wf["nodes"]):
        raise SystemExit("ERRO: este workflow já está na 0.6.17 (nada a fazer).")
    feitas = []
    for no, campo, old, new in TROCAS[k]:
        if no not in nos:
            raise SystemExit("ERRO: nó \"%s\" não encontrado. Nada foi gravado." % no)
        txt = nos[no]["parameters"].get(campo, "")
        c = txt.count(old)
        if c != 1:
            raise SystemExit("ERRO: no nó \"%s\" o trecho esperado aparece %d vez(es) (esperado 1). Nada foi gravado.\n  trecho: %s" % (no, c, old[:110]))
        nos[no]["parameters"][campo] = txt.replace(old, new)
        feitas.append(no + " (" + campo + ")")
    return k, feitas


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    ent, sai = sys.argv[1], sys.argv[2]
    dado = json.load(open(ent, encoding="utf-8"))
    wf = dado[0] if isinstance(dado, list) else dado
    k, feitas = aplicar(wf)
    with open(sai, "w", encoding="utf-8") as f:
        json.dump(dado, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("WF %s: %d trocas (%s)" % (k, len(feitas), "; ".join(feitas)))
    print("gravado:", sai)


if __name__ == "__main__":
    main()
