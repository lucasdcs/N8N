#!/usr/bin/env python3
"""Gera a copia "[SIM]" do WF 07 (FAC) para o n8n de TESTE, ligada ao simulador.
  python3 gerar_sim_fac.py <07_FAC_Atendimento_WhatsApp.json> <saida.json>
Muda: nome e id fixo; webhook /webhook/sim-fac-whatsapp; Postgres = "Postgres SIMULADOR"; WAHA fixo no simulador e sem credencial."""
import json, sys

SIM = "http://ixc-simulador:3999"
wf = json.load(open(sys.argv[1], encoding="utf-8"))
wf.update({"id": "SimIxcWf07FacBot", "name": "[SIM] " + wf["name"], "active": False})
D = "={{ $('FAC: Decidir').first().json.waha_url"
for n in wf["nodes"]:
    p, cred = n["parameters"], n.get("credentials") or {}
    if "postgres" in cred:
        cred["postgres"] = {"id": "SimIxcPostgres01", "name": "Postgres SIMULADOR"}
    if n["type"].endswith("webhook"):
        p["path"] = n["webhookId"] = "sim-fac-whatsapp"
    if n["type"].endswith("httpRequest"):
        n.pop("credentials", None)
        p["authentication"] = "none"
        p.pop("genericAuthType", None)
        assert p["url"].startswith(D), p["url"]
        p["url"] = "={{ '" + SIM + "'" + p["url"][len(D):]
    if n["name"] == "FAC: Decidir":
        assert p["jsCode"].count("waha_url: C.waha_url") == 1
        p["jsCode"] = p["jsCode"].replace("waha_url: C.waha_url", "waha_url: '" + SIM + "'")
txt = json.dumps(wf, ensure_ascii=False)
assert "Postgres IXC State" not in txt and "wahaApiKey01" not in txt and "C.waha_url" not in txt
assert all(n["parameters"]["url"].startswith("={{ '" + SIM + "'") for n in wf["nodes"] if n["type"].endswith("httpRequest"))
json.dump(wf, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("ok", sys.argv[2], "->", wf["name"])
