/* Painel do Bot 0.6.2 — variáveis recolhíveis, paginação (Variáveis, FAC, Últimos envios) e "Enviado para" no histórico de 3 meses.
 * Painel do Bot 0.5.0 — o painel OPERA o bot (whatsapp-ixc): aba Operação, parâmetros e bases editáveis, mensagens,
 * cadastros e leitura do banco do bot (schema ixc).
 * Só existem no HTML as seções que o perfil vê; o JSON também só traz essas.
 * 0.5.1: Rodar agora (webhook do whatsapp-ixc 0.6.5) e Nova base (administrador; nasce inativa a partir do último evento do IXC).
 * 0.5.0: aba Operação — modo de envio (REAL pede digitar REAL), workflows do n8n (estado, última execução, último erro,
 *        pausar/retomar), sessão do WAHA, bases do IXC (editar; trocar token só administrador) e auditoria; parâmetros editáveis.
 * 0.4.2: variável por shopping (um valor para cada shopping + padrão) e variáveis do bot (listar, descrição/exemplo, desativar).
 * 0.4.1: aba Variáveis ({nome} = valor fixo nas mensagens novas) e {shopping} na frase da mensagem nova.
 * 0.4.0: Mensagens — mensagens novas (resposta no grupo a frases escolhidas: criar/editar/excluir) e ativar/desativar qualquer mensagem.
 * 0.3.0: cadastros (shoppings com escala e apelidos, técnicos, contatos de setor) com novo/editar/excluir.
 * 0.2.0: edição de mensagens (salvar, restaurar padrão, histórico) e perguntas (criar, editar, ligar/desligar, excluir).
 * Todo texto vindo do banco entra via textContent; a pré-visualização do WhatsApp escapa o texto antes de formatar.
 */
(function iniciar() {
  'use strict';

  if (document.readyState !== 'complete') { window.addEventListener('load', iniciar); return; }
  var raiz = document.getElementById('pbot');
  if (!raiz) return;

  var API = raiz.getAttribute('data-api');
  var DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
  var DIAS_TXT = { seg: 'Seg', ter: 'Ter', qua: 'Qua', qui: 'Qui', sex: 'Sex', sab: 'Sáb', dom: 'Dom' };
  var dados = null;
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined && txt !== null) e.textContent = String(txt); return e; }
  function pill(txt, cor) { var s = el('span', 'pbot-st', txt); s.style.setProperty('--c', cor || '#64748b'); return s; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function fone(f) {
    var d = String(f || '').replace(/\D/g, '');
    if (d.length === 12 || d.length === 13) { var dd = d.slice(2, 4), n = d.slice(4); return '(' + dd + ') ' + n.slice(0, n.length - 4) + '-' + n.slice(-4); }
    return f || '';
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function normFrase(s) { return norm(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function param(chave) { var p = arr(dados && dados.parametros).filter(function (x) { return x.chave === chave; })[0]; return p ? p.valor : null; }

  function tabela(t, cab, linhas, vazio) {
    if (!t) return;
    t.textContent = '';
    var th = el('thead'), tr = el('tr');
    cab.forEach(function (c) { tr.appendChild(el('th', null, c)); });
    th.appendChild(tr); t.appendChild(th);
    var tb = el('tbody');
    if (!linhas.length) { var r = el('tr'), td = el('td', 'pbot-vazio', vazio || 'Nada para mostrar.'); td.colSpan = cab.length; r.appendChild(td); tb.appendChild(r); }
    linhas.forEach(function (cels) {
      var r = el('tr');
      cels.forEach(function (c) { var td = el('td'); if (c instanceof Node) td.appendChild(c); else td.textContent = c === null || c === undefined ? '' : String(c); r.appendChild(td); });
      tb.appendChild(r);
    });
    t.appendChild(tb);
  }
  // ---------------------------------------------------------------- 0.6.2: paginação (uma por tabela, independentes)
  var POR_PAGINA = [10, 25, 50, 100];
  var pagEstado = {};   // id da tabela -> { pag, por }
  function estadoPag(id) {
    if (!pagEstado[id]) {
      var por = 0;
      try { por = +window.localStorage.getItem('pbot.por.' + id); } catch (e) { por = 0; }
      pagEstado[id] = { pag: 1, por: POR_PAGINA.indexOf(por) >= 0 ? por : POR_PAGINA[0] };
    }
    return pagEstado[id];
  }
  /** Rodapé « ‹ 1–10 de 23 › » + "por página", logo abaixo da tabela. */
  function rodapePag(t, total, redesenhar) {
    var id = t.id, e = estadoPag(id), wrap = t.parentNode, velho = $(id + '-pag');
    var foco = velho && velho.contains(document.activeElement) ? document.activeElement.getAttribute('data-pag') : null;
    if (velho) velho.remove();
    if (!total) return;
    var paginas = Math.ceil(total / e.por), r = el('div', 'pbot-pag'); r.id = id + '-pag';
    var nav = el('div', 'pbot-pag-nav');
    var ir = function (nome, icone, titulo, destino) {
      var b = botao('ico', icone, null, titulo); b.setAttribute('data-pag', nome); b.setAttribute('aria-label', titulo);
      b.disabled = destino < 1 || destino > paginas || destino === e.pag;
      b.addEventListener('click', function () { e.pag = destino; redesenhar(); });
      nav.appendChild(b);
    };
    ir('primeira', 'ti-chevrons-left', 'Primeira página', 1);
    ir('anterior', 'ti-chevron-left', 'Página anterior', e.pag - 1);
    nav.appendChild(el('span', 'pbot-pag-info', ((e.pag - 1) * e.por + 1) + '–' + Math.min(e.pag * e.por, total) + ' de ' + total));
    ir('proxima', 'ti-chevron-right', 'Próxima página', e.pag + 1);
    ir('ultima', 'ti-chevrons-right', 'Última página', paginas);
    r.appendChild(nav);
    var rot = el('label', 'pbot-pag-por'), s = el('select', 'form-select form-select-sm'); s.setAttribute('data-pag', 'por');
    POR_PAGINA.forEach(function (n) { var o = el('option', null, n); o.value = n; s.appendChild(o); });
    s.value = e.por;
    s.addEventListener('change', function () {
      e.por = +s.value; e.pag = 1;
      try { window.localStorage.setItem('pbot.por.' + id, String(e.por)); } catch (x) { /* só lembra a escolha */ }
      redesenhar();
    });
    rot.appendChild(s); rot.appendChild(document.createTextNode(' por página')); r.appendChild(rot);
    wrap.parentNode.insertBefore(r, wrap.nextSibling);
    if (foco) { var alvo = r.querySelector('[data-pag="' + foco + '"]'); if (alvo && !alvo.disabled) alvo.focus(); }
  }
  /** tabela() só com a página atual; "linha" monta as células de um item. */
  function tabelaPag(t, cab, itens, linha, vazio, depois) {
    if (!t) return;
    var e = estadoPag(t.id);
    e.pag = Math.min(Math.max(1, e.pag), Math.max(1, Math.ceil(itens.length / e.por)));
    var pagina = itens.slice((e.pag - 1) * e.por, e.pag * e.por);
    tabela(t, cab, pagina.map(linha), vazio);
    if (depois) depois(pagina);
    rodapePag(t, itens.length, function () { tabelaPag(t, cab, itens, linha, vazio, depois); });
  }
  function bloco() { var d = el('div'); for (var i = 0; i < arguments.length; i++) { var a = arguments[i]; if (a) d.appendChild(a instanceof Node ? a : el('div', null, a)); } return d; }

  // ---------------------------------------------------------------- visão geral
  function eventosDe(tipos) {
    var r = { ok: 0, falha: 0, ignorado: 0, simulado: 0, ultimo: '' };
    arr(dados.eventos).forEach(function (e) {
      if (tipos.indexOf(e.tipo) < 0 && !(tipos.indexOf('lembrete*') >= 0 && /^lembrete/.test(e.tipo))) return;
      r.ok += +e.ok || 0; r.falha += +e.falha || 0; r.ignorado += +e.ignorado || 0; r.simulado += +e.simulado || 0;
      if (e.ultimo && e.ultimo > r.ultimo) r.ultimo = e.ultimo;
    });
    return r;
  }
  function modo(v) {
    var m = String(v || '').toUpperCase();
    if (m === 'REAL') return pill('REAL — envia nos grupos', '#16a34a');
    if (m === 'SIMULAR') return pill('SIMULAR — só para o número de teste', '#d97706');
    if (m === 'NENHUM') return pill('NENHUM — não envia', '#64748b');
    return pill(m || '—', '#64748b');
  }
  function card(icone, titulo, quando, descricao, chips, rodape) {
    var c = el('div', 'pbot-card');
    var h = el('div', 'pbot-card-cab');
    h.appendChild(el('i', 'ti ' + icone));
    var tt = el('div'); tt.appendChild(el('b', null, titulo)); tt.appendChild(el('div', 'pbot-sub', quando)); h.appendChild(tt);
    c.appendChild(h);
    c.appendChild(el('p', 'pbot-card-desc', descricao));
    var ch = el('div', 'pbot-chips'); chips.forEach(function (x) { if (x) ch.appendChild(x); }); c.appendChild(ch);
    if (rodape) c.appendChild(el('div', 'pbot-card-rod', rodape));
    return c;
  }
  function geral() {
    var f = $('pbot-funcoes'); if (!f) return;
    f.textContent = '';
    var bases = arr(dados.empresas).filter(function (e) { return e.ativo; }).map(function (e) { return e.id; }).join(', ') || '—';
    var n = eventosDe(['notificacao']), l = eventosDe(['lembrete*']);
    var envioLemb = param('envio_lembretes');
    var sync = dados.escala_sync || {}, cont = dados.contagens || {};

    f.appendChild(card('ti-bell-ringing', 'Avisos de chamados', 'workflow 01 · a cada 3 min',
      'Lê os chamados (O.S.) novos, transferidos e assumidos nos IXCs (' + bases + ') e avisa no grupo dos técnicos marcando o responsável. Chamado sem técnico: aviso aos ' + (param('semtec_min') || '10') +
      ' min, reaviso nos horários ' + (param('realerta_horarios') || '—') + ' e "escalado" após ' + Math.round((+param('escalar_min') || 240) / 60) + ' h. Pedido de infra escrito na O.S. vai ao grupo de automação. Assuntos de projeto T.I e financeiros são ignorados.',
      [modo(param('envio')), pill('24 h: ' + n.ok + ' enviados', '#2563eb'), n.simulado ? pill(n.simulado + ' simulados', '#d97706') : null, n.falha ? pill(n.falha + ' falhas', '#dc2626') : null, pill(n.ignorado + ' ignorados', '#64748b')],
      n.ultimo ? 'último registro: ' + n.ultimo : 'sem registros nas últimas 24 h'));

    f.appendChild(card('ti-calendar-time', 'Lembretes de visita', 'workflow 02 · a cada 5 min',
      'Avisa o técnico antes de cada visita agendada na O.S. (1 hora antes e perto do horário)' + (param('lembrete_privado') === 'sim' ? ', no particular do técnico' : ', no grupo') +
      (param('planta_ativo') === 'nao' ? '.' : ', com a planta da loja quando houver.'),
      [modo(envioLemb !== null && envioLemb !== '' ? envioLemb : param('envio')), pill('24 h: ' + l.ok + ' enviados', '#2563eb'), l.simulado ? pill(l.simulado + ' simulados', '#d97706') : null, l.falha ? pill(l.falha + ' falhas', '#dc2626') : null],
      l.ultimo ? 'último registro: ' + l.ultimo : 'sem lembretes nas últimas 24 h'));

    f.appendChild(card('ti-message-chatbot', 'Bot de escalas e comandos', 'workflow 03 · ao receber mensagem no grupo',
      'Responde "quem está no <shopping>?" com o técnico, telefone e horário de hoje e amanhã; responde "algum N2?", "alguém do financeiro?" e outros setores; aceita os comandos "ixc ..." no grupo de automação (com confirmação "ixc ok").',
      [pill((+cont.shoppings || 0) + ' shoppings', '#0891b2'), pill((+cont.tecnicos || 0) + ' técnicos', '#0891b2'), pill((+cont.contatos || 0) + ' contatos de setor', '#0891b2')],
      'sessão do WhatsApp: ' + (param('waha_session') || '—')));

    var trocas = param('escala_trocar_nomes');
    f.appendChild(card('ti-table-import', 'Escala da planilha', 'workflow 04 · de hora em hora (minuto 20)',
      'Lê a aba HOJE da planilha ESCALAS e grava quem trabalha hoje e amanhã nos shoppings 12x36' + (param('escala_ler_porto_belo') === 'nao' ? '' : ' e em Porto Belo/Tijucas') + '. 3 falhas seguidas avisam no grupo de automação.',
      [(+sync.hoje || 0) > 0 ? pill('hoje: ' + sync.hoje + ' registros', '#16a34a') : pill('hoje: sem escala do dia', '#dc2626'),
        pill('amanhã: ' + (+sync.amanha || 0), (+sync.amanha || 0) > 0 ? '#16a34a' : '#d97706'),
        trocas ? pill('trocas: ' + trocas, '#9333ea') : null],
      sync.em ? 'última leitura: ' + String(sync.em).slice(0, 16).replace('T', ' ') : 'nunca leu'));

    tabela($('pbot-empresas'), ['Base', 'Nome', 'Ativa', 'Último evento lido', 'Atualizado', 'Assuntos ignorados', 'Financeiros', 'Sem técnico e sem shopping'],
      arr(dados.empresas).map(function (e) {
        return [e.id, e.nome, e.ativo ? pill('sim', '#16a34a') : pill('não', '#64748b'), e.last_evento_id, e.atualizado || '', e.n_ignorar, e.n_financeiro, e.semtec_sem_local ? 'avisa' : 'ignora'];
      }));
  }

  // ---------------------------------------------------------------- shoppings, técnicos, contatos
  function horariosTxt(h) {
    var grupos = [], ini = null, ant = null, valAnt = null;
    DIAS.forEach(function (d) {
      var v = (h || {})[d] || '';
      if (v === valAnt && ini !== null) { ant = d; return; }
      if (ini !== null && valAnt) grupos.push([ini, ant, valAnt]);
      ini = d; ant = d; valAnt = v;
    });
    if (ini !== null && valAnt) grupos.push([ini, ant, valAnt]);
    return grupos.map(function (g) { return (g[0] === g[1] ? DIAS_TXT[g[0]] : DIAS_TXT[g[0]] + '–' + DIAS_TXT[g[1]]) + ' ' + g[2].replace(/-/g, '–'); }).join(' · ') || 'sem horário';
  }
  function shoppings() {
    if (!$('pbot-shoppings')) return;
    var q = norm($('pbot-busca-loc').value);
    var lista = arr(dados.shoppings).filter(function (s) {
      return !q || norm([s.empresa, s.nome, s.quem.texto, s.equipe, s.tec_nome].join(' ')).indexOf(q) >= 0;
    });
    $('pbot-legenda-loc').textContent = lista.length + ' de ' + arr(dados.shoppings).length + ' shoppings · hoje é ' + DIAS_TXT[dados.dia_hoje] + ' ' + (dados.hora || '');
    var eS = pode('escala', 'editar'), xS = pode('escala', 'excluir');
    barra('pbot-shoppings', 'Novo shopping', eS ? function () { formShopping(null); } : null);
    tabela($('pbot-shoppings'), ['Base', 'Shopping', 'Tipo', 'Responde hoje', 'Amanhã', 'Hoje atende', 'Horários', 'Observação'].concat(eS || xS ? [''] : []),
      lista.map(function (s) {
        var quem = bloco(el('b', null, s.quem.texto), el('small', 'pbot-sub', s.quem.fonte + (s.tec_fone ? ' · ' + fone(s.tec_fone) : '')));
        var tipo = pill(s.tipo, s.tipo === '12x36' ? '#9333ea' : s.tipo === 'escala' ? '#0891b2' : '#64748b');
        var amanha = s.tipo === '12x36' ? (s.dia_amanha || '—') : '';  // 0.6.5: escala (equipe) não usa a planilha
        var hHoje = s.horarios[dados.dia_hoje];
        var atende = hHoje ? pill(hHoje.replace(/-/g, '–'), '#16a34a') : pill('não atende', '#64748b');
        var linha = [s.empresa, s.nome, tipo, quem, amanha, atende, horariosTxt(s.horarios), s.obs];
        if (eS || xS) linha.push(acoesLinha(eS, xS, function () { formShopping(s); }, function (x) {
          excluirEm('shopping_excluir', { empresa: s.empresa, id_condominio: s.id_condominio }, 'Shopping "' + s.nome + '" excluído.', x); }, s.nome));
        return linha;
      }), 'Nenhum shopping cadastrado no bot.');
  }
  function tecnicos() {
    if (!$('pbot-tecnicos')) return;
    var q = norm($('pbot-busca-tec').value);
    var lista = arr(dados.tecnicos).filter(function (t) { return !q || norm([t.empresa, t.nome, t.shoppings, t.id_func].join(' ')).indexOf(q) >= 0; });
    var eT = pode('cadastros', 'editar'), xT = pode('cadastros', 'excluir');
    barra('pbot-tecnicos', 'Novo técnico', eT ? function () { formTecnico(null); } : null);
    tabela($('pbot-tecnicos'), ['Base', 'Id no IXC', 'Nome', 'Na planilha', 'WhatsApp', 'Técnico padrão em', 'Marcado sem técnico em'].concat(eT || xT ? [''] : []),
      lista.map(function (t) {
        var l = [t.empresa, t.id_func, t.nome, t.nome_planilha || '—', fone(t.fone), t.shoppings || '—', t.marcado_em || '—'];
        if (eT || xT) l.push(acoesLinha(eT, xT, function () { formTecnico(t); }, function (x) {
          excluirEm('tecnico_excluir', { empresa: t.empresa, id_func: t.id_func }, 'Técnico "' + t.nome + '" excluído.', x); }, t.nome));
        return l;
      }), 'Nenhum técnico.');
  }
  function contatos() {
    var eC = pode('cadastros', 'editar'), xC = pode('cadastros', 'excluir');
    barra('pbot-contatos', 'Novo contato', eC ? function () { formContato(null); } : null);
    tabela($('pbot-contatos'), ['Setor', 'Ordem', 'Nome', 'WhatsApp', 'Horários', 'Escala 12x36', 'Ativo', 'Observação'].concat(eC || xC ? [''] : []),
      arr(dados.contatos).map(function (c) {
        var l = [String(c.setor).toUpperCase(), c.ordem, c.nome, fone(c.fone), c.escala ? '—' : horariosTxt(c.horarios), c.escala || '', c.ativo ? pill('sim', '#16a34a') : pill('não', '#64748b'), c.obs];
        if (eC || xC) l.push(acoesLinha(eC, xC, function () { formContato(c); }, function (x) {
          excluirEm('contato_excluir', { id: c.id }, 'Contato "' + c.nome + '" excluído.', x); }, c.nome));
        return l;
      }), 'Nenhum contato de setor.');
  }
  function parametros() {
    if (!$('pbot-parametros')) return;
    var lista = arr(dados.parametros).slice().sort(function (a, b) { return (b.principal - a.principal) || (a.chave < b.chave ? -1 : 1); });
    var ed = pode('config', 'editar');   // 0.5.0: editar o valor (validado pelo tipo) com registro em auditoria
    tabela($('pbot-parametros'), ['Parâmetro', 'Valor', 'Para que serve'].concat(ed ? [''] : []),
      lista.map(function (p) {
        var l = [el('code', null, p.chave), p.valor === '' ? '(vazio)' : p.valor, (tipos()[p.chave] || {}).rotulo || p.descricao];
        if (ed) { var b = botao('ico', 'ti-pencil', null, 'Editar ' + p.chave); b.addEventListener('click', function () { formParametro(p); }); l.push(b); }
        return l;
      }));
    auditoriaEm($('pbot-param-auditoria'), dados.auditoria === null ? null : arr(dados.auditoria).filter(function (a) { return a.acao === 'parametro' || a.acao.indexOf('base') === 0; }));
    tabela($('pbot-feriados'), ['Data', 'Base', 'Shopping', 'Descrição'],
      arr(dados.feriados).map(function (f) { return [String(f.data).split('-').reverse().join('/'), f.empresa || 'todas', f.id_condominio || 'todos', f.descricao]; }), 'Nenhum feriado cadastrado à frente.');
  }
  /** Célula "Enviado para": número (com o nome, se for conhecido) ou grupo (com quem foi marcado). */
  function envioPara(e) {
    var p = e.para;
    if (!p) return '—';
    var d = el('div', 'pbot-para');
    if (p.tipo === 'numero') {
      d.appendChild(el('b', null, fone(p.fone)));
      if (p.nome) d.appendChild(el('div', 'pbot-sub', p.nome));
    } else {
      d.appendChild(el('b', null, 'Grupo'));
      d.appendChild(el('div', 'pbot-sub', p.nome));
      if (arr(e.marcados).length) d.appendChild(el('div', 'pbot-sub', 'marcou: ' + e.marcados.map(function (m) { return m.nome || fone(m.fone); }).join(', ')));
    }
    if (e.motivo === 'SIMULADO') d.appendChild(el('div', 'pbot-para-sim', 'simulado: saiu para o número de teste'));
    return d;
  }
  var envioPedido = 0;   // descarta a resposta de um pedido antigo (cliques rápidos na paginação)
  function eventos() {
    var t = $('pbot-eventos'); if (!t) return;
    var cor = { ok: '#16a34a', falha: '#dc2626', ignorado: '#64748b', erro: '#dc2626' };
    var e = estadoPag(t.id), n = ++envioPedido;
    var cab = ['Quando', 'Base', 'Tipo', 'Status', 'Enviado para', 'Motivo', 'Protocolo', 'Mensagem'];
    var falhou = function (msg) { tabela(t, cab, [], msg); rodapePag(t, 0); };
    return fetch(API + '?acao=envios&pag=' + e.pag + '&por=' + e.por, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Resposta inválida do servidor (HTTP ' + r.status + ').' }; }); })
      .then(function (j) {
        if (n !== envioPedido) return;
        if (!j || !j.ok) { falhou((j && j.erro) || 'Não foi possível ler os envios.'); return; }
        e.pag = j.pag;
        tabela(t, cab, arr(j.itens).map(function (x) { return [x.em, x.empresa, x.tipo, pill(x.status, cor[x.status]), envioPara(x), x.motivo, x.protocolo, x.texto]; }), 'Nenhum envio nos últimos 3 meses.');
        rodapePag(t, j.total, eventos);
      })
      .catch(function (err) { if (n === envioPedido) falhou('Falha de rede: ' + err.message); });
  }

  // ---------------------------------------------------------------- mensagens
  var GRUPO_CURTO = {
    'Bot de escalas (perguntas no grupo)': 'Bot de escalas',
    'Setores (algum N2? / financeiro? …)': 'Setores',
    'Comandos ixc (alterações pelo grupo)': 'Comandos ixc',
    'Avisos de chamado (grupo do shopping)': 'Avisos de chamado',
    'Lembretes de visita': 'Lembretes',
    'Alertas internos (grupo de automação)': 'Alertas',
    'Mensagens novas (respostas no grupo)': 'Novas'
  };
  var NOVA = '__nova__';   // msgSel do formulário de mensagem nova
  var SETOR_TXT = { n2: 'Suporte N2', financeiro: 'Financeiro', comercial: 'Comercial', compras: 'Compras', rh: 'RH' };
  // valores de exemplo da pré-visualização (fictícios)
  var EXEMPLO = {
    shopping: 'Shopping Exemplo', empresa: 'BASE', regime: ' · 12x36', rotulo: 'Hoje', dia: 'Seg', data: '24/11', horario: '10:00–22:00',
    status: ' · 🟢 em atendimento (até 22:00)', tecnico: 'Técnico A', telefone: '@5541999990001', semana: 'Seg–Sáb 10:00–22:00 · Dom 14:00–20:00',
    inicio: '10:00', fim: '18:00', hora: '10:24', nome: 'Técnico A', quando: 'amanhã', setores: 'Financeiro', alteracao: 'número do Técnico A → (41) 99999-0001',
    busca: 'xpto', marcados: '@5541999990001', tempo: '2h', plantao: 'Técnico B', protocolo: '202611240001', assunto: 'Ativação', cliente: 'Cliente Exemplo Ltda',
    loja: 'Loja 101', resumo: 'Cliente sem sinal desde ontem.', ate: ' (até 11:00)', local: 'Piso L2', loja_nome: 'Loja Exemplo', onde: 'Shopping Exemplo, Loja 101',
    minutos: '10 minutos', visita: 'na *Loja Exemplo*', na_empresa: ' na BASE', janela: 'em 1 hora', erro: 'a planilha não devolveu CSV (acesso mudou?)', grupo: '1203630000000000@g.us'
  };
  var msgFiltro = 'todas', msgSel = null;

  function msgs() { return arr(dados.mensagens && dados.mensagens.itens); }
  function pergs() { return dados.perguntas ? arr(dados.perguntas.itens) : null; }
  function textoAtual(m) { return m.texto !== null && m.texto !== undefined ? m.texto : m.texto_padrao; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /** Formatação do WhatsApp sobre texto já escapado: *negrito*, _itálico_, ~riscado~; {variavel} vira o valor de exemplo. */
  function whats(s, realce) {
    var h = esc(s)
      .replace(/\{([a-z_]+)\}/g, function (x, v) { return '<span class="pbot-var">' + esc(EXEMPLO[v] !== undefined ? EXEMPLO[v] : v) + '</span>'; })
      .replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|[\s(])_([^_\n]+)_/g, '$1<i>$2</i>').replace(/~([^~\n]+)~/g, '<s>$1</s>');
    return realce ? '<span class="pbot-realce">' + h + '</span>' : h;
  }
  function porChave(k) { return msgs().filter(function (m) { return m.chave === k; })[0]; }

  function msgLista() {
    var itens = $('pbot-msg-itens'), filtros = $('pbot-msg-filtros');
    if (!itens) return;
    var todas = msgs();
    if (dados.mensagens && dados.mensagens.instalado === false) {
      itens.textContent = '';
      var av = el('div', 'pbot-aviso');
      av.appendChild(el('i', 'ti ti-database-off'));
      av.appendChild(bloco(el('b', null, 'Tabelas de mensagens ainda não criadas no banco do bot.'),
        'Rode o painelbot/sql/01-mensagens-perguntas.sql e depois o 02-usuario-painel.sql no Postgres do bot (ver roteiro da 0.1.0).'));
      itens.appendChild(av);
      $('pbot-msg-ed').textContent = '';
      filtros.textContent = '';
      return;
    }
    // filtros
    var cont = { todas: todas.length, personalizadas: todas.filter(function (m) { return m.personalizada; }).length, desativadas: todas.filter(function (m) { return m.ativo === false; }).length };
    var ordemG = [];
    todas.forEach(function (m) { if (ordemG.indexOf(m.grupo) < 0) ordemG.push(m.grupo); cont[m.grupo] = (cont[m.grupo] || 0) + 1; });
    filtros.textContent = '';
    // 0.4.0: botão "Nova mensagem" (Mensagens > Editar, banco com as colunas da 0.4.0)
    var topo = $('pbot-msg-topo');
    if (!topo) { topo = el('div', 'pbot-msg-topo'); topo.id = 'pbot-msg-topo'; filtros.parentNode.insertBefore(topo, filtros); }
    topo.textContent = '';
    if (pode('mensagens', 'editar') && dados.mensagens && dados.mensagens.colunas040) {
      var bn = botao('pri', 'ti-plus', 'Nova mensagem', 'Resposta automática no grupo quando alguém escreve uma das frases que você escolher');
      bn.addEventListener('click', function () { if (msgSel !== NOVA && !descartar()) return; msgSel = NOVA; msgLista(); });
      topo.appendChild(bn);
    } else if (pode('mensagens', 'editar') && dados.mensagens && dados.mensagens.colunas040 === false) {
      topo.appendChild(el('div', 'pbot-pq-nota', 'Para criar e desativar mensagens, rode o painelbot/sql/01-mensagens-perguntas.sql desta versão no banco do bot.'));
    }
    [['todas', 'Todas']].concat(ordemG.map(function (g) { return [g, GRUPO_CURTO[g] || g]; })).concat([['personalizadas', 'Personalizadas']]).concat(cont.desativadas ? [['desativadas', 'Desativadas']] : []).forEach(function (f) {
      var b = el('button', 'pbot-chip' + (msgFiltro === f[0] ? ' ativo' : ''), f[1] + ' ' + (cont[f[0]] || 0));
      b.type = 'button';
      b.addEventListener('click', function () { msgFiltro = f[0]; msgLista(); });
      filtros.appendChild(b);
    });
    // lista
    var q = norm($('pbot-busca-msg').value), ps = pergs() || [];
    var lista = todas.filter(function (m) {
      if (msgFiltro === 'personalizadas' && !m.personalizada) return false;
      if (msgFiltro === 'desativadas' && m.ativo !== false) return false;
      if (msgFiltro !== 'todas' && msgFiltro !== 'personalizadas' && msgFiltro !== 'desativadas' && m.grupo !== msgFiltro) return false;
      if (!q) return true;
      var alvo = /^setor\.titulo\.(.+)$/.exec(m.chave);
      var frases = alvo ? ps.filter(function (p) { return p.alvo === alvo[1]; }).map(function (p) { return p.frase; }).join(' ') : '';
      return norm([m.chave, m.titulo, textoAtual(m), m.exemplo, frases, arr(m.frases).join(' ')].join(' ')).indexOf(q) >= 0;
    });
    itens.textContent = '';
    if (!lista.length) { itens.appendChild(el('div', 'pbot-vazio', 'Nenhuma mensagem com esse filtro.')); }
    var g0 = null;
    lista.forEach(function (m) {
      if (m.grupo !== g0) {
        g0 = m.grupo;
        var gh = el('div', 'pbot-msg-grupo'); gh.appendChild(el('span', null, m.grupo)); gh.appendChild(el('span', null, lista.filter(function (x) { return x.grupo === g0; }).length));
        itens.appendChild(gh);
      }
      var it = el('button', 'pbot-msg-item' + (msgSel === m.chave ? ' sel' : ''));
      it.type = 'button';
      it.setAttribute('data-chave', m.chave);
      var t = el('div', 'pbot-msg-t', m.titulo);
      if (m.personalizada) t.appendChild(el('span', 'pbot-tag pers', 'personalizada'));
      if (m.ativo === false) { t.appendChild(el('span', 'pbot-tag off', 'desativada')); it.classList.add('off'); }
      if (m.figurinha) { var tg = el('span', 'pbot-tag fig'); tg.appendChild(el('i', 'ti ti-sticker')); tg.title = 'com figurinha (' + (m.figurinha.ordem === 'antes' ? 'antes' : 'depois') + ' do texto)'; t.appendChild(tg); }   // 0.6.4
      it.appendChild(t);
      it.appendChild(el('div', 'pbot-msg-s', textoAtual(m).split('\n')[0]));
      it.addEventListener('click', function () { if (m.chave !== msgSel && !descartar()) return; msgSel = m.chave; msgLista(); });
      itens.appendChild(it);
    });
    if (msgSel !== NOVA && (!msgSel || !lista.some(function (m) { return m.chave === msgSel; }))) msgSel = lista.length ? lista[0].chave : null;
    Array.prototype.forEach.call(itens.querySelectorAll('.pbot-msg-item'), function (b) { b.classList.toggle('sel', b.getAttribute('data-chave') === msgSel); });
    if (!sujo || editorDe !== msgSel) msgEditor();   // buscar/filtrar não apaga o que está sendo digitado
  }

  // ---------------------------------------------------------------- 0.2.0: gravação
  var API_ACAO = raiz.getAttribute('data-acao');
  var D = (function () { try { return JSON.parse(raiz.getAttribute('data-direitos') || '{}') || {}; } catch (e) { return {}; } })();
  function pode(area, o) { return !!(D[area] && D[area][o]); }
  function csrf() { var m = document.querySelector('meta[property="glpi:csrf_token"]'); return m ? m.getAttribute('content') : ''; }
  function post(acao, corpo) {
    return fetch(API_ACAO, { method: 'POST', credentials: 'same-origin', body: JSON.stringify(Object.assign({ acao: acao }, corpo || {})),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Glpi-Csrf-Token': csrf() } })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Resposta inválida do servidor (HTTP ' + r.status + ').' }; }); })
      .catch(function (e) { return { ok: false, erro: 'Falha de rede: ' + e.message }; });
  }
  function aviso(alvo, ok, txt) {
    if (!alvo) return;
    alvo.textContent = txt || ''; alvo.className = 'pbot-retorno' + (txt ? (ok ? ' ok' : ' erro') : '');
  }
  function trocarMensagem(nova) {
    var l = msgs();
    for (var i = 0; i < l.length; i++) if (l[i].chave === nova.chave) { l[i] = nova; return; }
  }
  function trocarPergunta(p, excluir) {
    var l = pergs(); if (!l) return;
    for (var i = 0; i < l.length; i++) if (l[i].id === (excluir ? p : p.id)) { if (excluir) l.splice(i, 1); else l[i] = p; return; }
    if (!excluir) l.push(p);
  }
  var sujo = false, editorDe = null;

  function testarFrase(txt, lista) {
    var n = ' ' + normFrase(txt) + ' ';
    if (normFrase(txt).length > 200) return null;
    for (var i = 0; i < lista.length; i++) {
      var p = lista[i];
      if (p.ativo && n.indexOf(' ' + normFrase(p.frase) + ' ') >= 0) return p;
    }
    return null;
  }
  /** Conferência antes de gravar (o servidor confere de novo). @return {erro, aviso} */
  function conferirFrase(frase, alvo, id) {
    var n = normFrase(frase), l = pergs() || [];
    if (!n) return { erro: 'Escreva a pergunta.' };
    if (String(frase).trim().length > 80) return { erro: 'Máximo 80 caracteres.' };
    if (n.split(' ').length < 2) return { erro: 'Use pelo menos 2 palavras.' };
    for (var i = 0; i < l.length; i++) {
      if (l[i].id === id) continue;
      if (normFrase(l[i].frase) === n) return { erro: l[i].alvo === alvo ? 'Já existe: "' + l[i].frase + '".' : 'Essa frase já aciona ' + SETOR_TXT[l[i].alvo] + '.' };
    }
    var nv = msgs().filter(function (m) { return m.nova && arr(m.frases).some(function (f) { return normFrase(f) === n; }); })[0];   // 0.4.0
    if (nv) return { erro: 'Essa frase já aciona a mensagem nova "' + nv.titulo + '".' };
    for (var j = 0; j < l.length; j++) {
      var o = normFrase(l[j].frase);
      if (l[j].id !== id && l[j].ativo && (n.indexOf(o) >= 0 || o.indexOf(n) >= 0)) return { aviso: 'Parecida com "' + l[j].frase + '" (' + SETOR_TXT[l[j].alvo] + ').' };
    }
    return {};
  }

  function botao(cls, icone, txt, titulo) {
    var b = el('button', 'pbot-bt ' + (cls || '')); b.type = 'button';
    if (icone) b.appendChild(el('i', 'ti ' + icone));
    if (txt) b.appendChild(document.createTextNode(txt));
    if (titulo) { b.title = titulo; b.setAttribute('aria-label', titulo); }
    return b;
  }

  function linhaPergunta(p, alvo, ret, redesenhar) {
    var tr = el('tr');
    var tdF = el('td'), tdO = el('td', null, p.padrao ? 'padrão do bot' : 'adicionada ' + p.criado_em + (p.criado_por ? ' por ' + p.criado_por : '')),
      tdS = el('td'), tdA = el('td', 'pbot-pq-ac');
    tdF.appendChild(el('span', p.ativo ? 'pbot-pq-f' : 'pbot-pq-f inat', p.frase));
    if (p.grupos === 'recados') tdF.appendChild(el('span', 'pbot-tag', 'só Recados'));
    if (pode('perguntas', 'editar')) {
      var sw = el('button', 'pbot-sw' + (p.ativo ? ' on' : '')); sw.type = 'button';
      sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', p.ativo ? 'true' : 'false');
      sw.title = p.ativo ? 'Ligada — clique para desligar' : 'Desligada — clique para ligar';
      sw.setAttribute('aria-label', sw.title);
      sw.addEventListener('click', function () {
        sw.disabled = true;
        post('pergunta_ligar', { id: p.id, ativo: !p.ativo }).then(function (j) {
          if (!j.ok) { aviso(ret, false, j.erro); sw.disabled = false; return; }
          trocarPergunta(j.pergunta); aviso(ret, true, '"' + p.frase + '" ' + (j.pergunta.ativo ? 'ligada.' : 'desligada.')); redesenhar();
        });
      });
      tdS.appendChild(sw);
    } else tdS.appendChild(p.ativo ? pill('ligada', '#16a34a') : pill('desligada', '#64748b'));
    if (!p.padrao && pode('perguntas', 'editar')) {
      var ed = botao('ico', 'ti-pencil', null, 'Editar a pergunta');
      ed.addEventListener('click', function () {
        tdF.textContent = '';
        var inp = el('input', 'form-control form-control-sm'); inp.value = p.frase; inp.maxLength = 80;
        var sel = el('select', 'form-select form-select-sm pbot-pq-grupos');
        [['todos', 'Todos os grupos'], ['recados', 'Só no Recados']].forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if (p.grupos === o[0]) op.selected = true; sel.appendChild(op); });
        var ok = botao('pri', 'ti-check', 'Salvar'), no = botao('', null, 'Cancelar');
        var lin = el('div', 'pbot-pq-form'); lin.appendChild(inp); lin.appendChild(sel); lin.appendChild(ok); lin.appendChild(no);
        tdF.appendChild(lin); inp.focus();
        no.addEventListener('click', redesenhar);
        ok.addEventListener('click', function () {
          var c = conferirFrase(inp.value, alvo, p.id);
          if (c.erro) { aviso(ret, false, c.erro); return; }
          ok.disabled = true;
          post('pergunta_editar', { id: p.id, frase: inp.value, grupos: sel.value }).then(function (j) {
            if (!j.ok) { aviso(ret, false, j.erro); ok.disabled = false; return; }
            trocarPergunta(j.pergunta); aviso(ret, true, 'Pergunta alterada.'); redesenhar();
          });
        });
      });
      tdA.appendChild(ed);
    }
    if (pode('perguntas', 'excluir')) {
      var ex = botao('ico perigo', 'ti-trash', null, p.padrao ? 'Excluir (pergunta padrão: some da lista e o bot para de responder; volta em "Restaurar padrões")' : 'Excluir a pergunta');
      ex.addEventListener('click', function () {
        if (!ex.classList.contains('confirmar')) { ex.classList.add('confirmar'); ex.appendChild(document.createTextNode(' Confirmar?')); return; }
        ex.disabled = true;
        post('pergunta_excluir', { id: p.id }).then(function (j) {
          if (!j.ok) { aviso(ret, false, j.erro); ex.disabled = false; return; }
          trocarPergunta(p.id, true);
          if (p.padrao && dados.perguntas) { dados.perguntas.excluidas = dados.perguntas.excluidas || {}; dados.perguntas.excluidas[p.alvo] = (dados.perguntas.excluidas[p.alvo] || 0) + 1; }
          aviso(ret, true, 'Pergunta "' + p.frase + '" excluída.' + (p.padrao ? ' (padrão: volta em "Restaurar padrões")' : '')); redesenhar();
        });
      });
      tdA.appendChild(ex);
    }
    [tdF, tdO, tdS, tdA].forEach(function (td) { tr.appendChild(td); });
    return tr;
  }

  function blocoPerguntas(m) {
    var caixa = el('div', 'pbot-pq');
    var alvo = /^setor\.titulo\.(.+)$/.exec(m.chave);
    var ps = pergs();
    var cab = el('div', 'pbot-pq-h');
    var tt = el('div');
    cab.appendChild(tt);
    caixa.appendChild(cab);
    if (alvo) {
      alvo = alvo[1];
      tt.appendChild(el('b', null, 'Perguntas que acionam esta resposta'));
      tt.appendChild(el('div', 'pbot-sub', SETOR_TXT[alvo] + (alvo === 'n2' ? ' · responde em qualquer grupo' : ' · responde no grupo Recados (nos outros grupos o bot indica o Recados)') + ' · acento, maiúscula e "?" não importam'));
      if (ps === null) { caixa.appendChild(el('div', 'pbot-pq-nota', 'Seu perfil não tem "Perguntas > Visualizar".')); return caixa; }
      if (dados.perguntas && dados.perguntas.instalado === false) { caixa.appendChild(el('div', 'pbot-pq-nota', 'Tabela de perguntas ainda não criada (rode o 01-mensagens-perguntas.sql).')); return caixa; }
      var ret = el('div', 'pbot-retorno');
      var corpo = el('div');
      var redesenhar = function () {
        corpo.textContent = '';
        var doAlvo = ps.filter(function (p) { return p.alvo === alvo; });
        var t = el('table', 'pbot-pq-tab');
        tabela(t, ['Pergunta', 'Origem', 'Situação', ''], [], 'Nenhuma pergunta cadastrada.');
        var tb = t.querySelector('tbody');
        if (doAlvo.length) { tb.textContent = ''; doAlvo.forEach(function (p) { tb.appendChild(linhaPergunta(p, alvo, ret, redesenhar)); }); }
        corpo.appendChild(t);
        // botões do cabeçalho
        var acoes = cab.querySelector('.pbot-pq-botoes'); if (acoes) acoes.remove();
        acoes = el('div', 'pbot-pq-botoes');
        var desligadas = doAlvo.filter(function (p) { return p.padrao && !p.ativo; }).length + (((dados.perguntas || {}).excluidas || {})[alvo] || 0);
        if (pode('perguntas', 'editar') && desligadas) {
          var rp = botao('', 'ti-restore', 'Restaurar padrões (' + desligadas + ')', 'Liga de novo as perguntas padrão do bot desligadas e traz de volta as excluídas');
          rp.addEventListener('click', function () {
            rp.disabled = true;
            post('perguntas_restaurar', { alvo: alvo }).then(function (j) {
              if (!j.ok) { aviso(ret, false, j.erro); rp.disabled = false; return; }
              ps.forEach(function (p) { if (p.alvo === alvo && p.padrao) p.ativo = true; });
              var tinha = ((dados.perguntas || {}).excluidas || {})[alvo];
              aviso(ret, true, j.religadas + ' pergunta(s) padrão restaurada(s).');
              if (tinha) carregar(); else redesenhar();   // as excluídas não estão na tela: recarrega
            });
          });
          acoes.appendChild(rp);
        }
        if (pode('perguntas', 'editar')) {
          var nv = botao('pri', 'ti-plus', 'Nova pergunta');
          nv.addEventListener('click', function () { form.hidden = false; nv.disabled = true; fInp.focus(); });
          acoes.appendChild(nv);
        }
        cab.appendChild(acoes);
      };
      // formulário de nova pergunta (só para quem tem Perguntas > Editar)
      var form = el('div', 'pbot-pq-novo'); form.hidden = true;
      form.appendChild(el('label', 'pbot-rot', 'O que a pessoa escreve no grupo'));
      var fInp = el('input', 'form-control'); fInp.maxLength = 80; fInp.placeholder = 'ex.: tem ' + SETOR_TXT[alvo].toLowerCase().replace('suporte ', '') + ' hoje';
      var fSel = el('select', 'form-select pbot-pq-grupos');
      [['todos', 'Todos os grupos do bot'], ['recados', 'Só no grupo Recados']].forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; fSel.appendChild(op); });
      var fChk = el('div', 'pbot-pq-chk');
      var fOk = botao('pri', 'ti-device-floppy', 'Salvar pergunta'), fNo = botao('', null, 'Cancelar');
      var lin = el('div', 'pbot-pq-form'); lin.appendChild(fInp); lin.appendChild(fSel); lin.appendChild(fOk); lin.appendChild(fNo);
      form.appendChild(lin); form.appendChild(fChk);
      form.appendChild(el('div', 'pbot-pq-nota', 'Vale em qualquer parte da mensagem, com as palavras inteiras e nessa ordem. Mensagens com mais de 200 caracteres não acionam o bot.'));
      fInp.addEventListener('input', function () {
        var c = conferirFrase(fInp.value, alvo, 0);
        fChk.textContent = fInp.value.trim() ? (c.erro || c.aviso || 'ok — "' + fInp.value.trim() + '" vai acionar ' + SETOR_TXT[alvo]) : '';
        fChk.className = 'pbot-pq-chk ' + (c.erro ? 'erro' : c.aviso ? 'aviso' : 'ok');
      });
      fNo.addEventListener('click', function () { form.hidden = true; fInp.value = ''; fChk.textContent = ''; redesenhar(); });
      fOk.addEventListener('click', function () {
        var c = conferirFrase(fInp.value, alvo, 0);
        if (c.erro) { aviso(ret, false, c.erro); return; }
        fOk.disabled = true;
        post('pergunta_criar', { alvo: alvo, frase: fInp.value, grupos: fSel.value }).then(function (j) {
          fOk.disabled = false;
          if (!j.ok) { aviso(ret, false, j.erro); return; }
          trocarPergunta(j.pergunta); aviso(ret, true, 'Pergunta "' + j.pergunta.frase + '" criada.');
          form.hidden = true; fInp.value = ''; fChk.textContent = ''; redesenhar();
        });
      });
      if (pode('perguntas', 'editar')) caixa.appendChild(form);
      caixa.appendChild(ret);
      caixa.appendChild(corpo);
      redesenhar();
      var teste = el('div', 'pbot-pq-teste');
      teste.appendChild(el('i', 'ti ti-flask'));
      var inp = el('input', 'form-control'); inp.type = 'text'; inp.maxLength = 300; inp.placeholder = 'Teste uma mensagem: ex. "bom dia, algum n2 disponível?"';
      var res = el('span', 'pbot-pq-res');
      inp.addEventListener('input', function () {
        if (!inp.value.trim()) { res.textContent = ''; res.className = 'pbot-pq-res'; return; }
        var p = testarFrase(inp.value, ps);
        if (p) { res.textContent = 'aciona: ' + SETOR_TXT[p.alvo] + ' (por "' + p.frase + '")'; res.className = 'pbot-pq-res ok'; }
        else { res.textContent = 'não aciona nenhuma resposta de setor'; res.className = 'pbot-pq-res nao'; }
      });
      teste.appendChild(inp); teste.appendChild(res);
      caixa.appendChild(teste);
      caixa.appendChild(el('div', 'pbot-pq-nota', 'As mudanças valem na próxima mensagem do grupo. Frase usada por uma mensagem nova (Mensagens > Nova mensagem) tem prioridade sobre o setor.'));
    } else if (/^setor\./.test(m.chave)) {
      tt.appendChild(el('b', null, 'Aparece nas respostas de setor'));
      tt.appendChild(el('div', 'pbot-sub', 'Trecho usado em todas as respostas de setor. As perguntas ficam no título de cada setor:'));
      var ch = el('div', 'pbot-chips pbot-pq-corpo');
      Object.keys(SETOR_TXT).forEach(function (s) {
        var n = ps ? ps.filter(function (p) { return p.alvo === s && p.ativo; }).length : null;
        var b = el('button', 'pbot-chip', SETOR_TXT[s] + (n !== null ? ' · ' + n + ' perguntas' : ''));
        b.type = 'button';
        b.addEventListener('click', function () { if (!descartar()) return; msgSel = 'setor.titulo.' + s; msgFiltro = 'todas'; msgLista(); });
        ch.appendChild(b);
      });
      caixa.appendChild(ch);
    } else if (/^escala\./.test(m.chave)) {
      tt.appendChild(el('b', null, 'Aparece nas respostas de shopping'));
      tt.appendChild(el('div', 'pbot-sub', 'Perguntas como "quem está no <shopping>?", "tem alguém no <shopping>?", "técnico do <shopping>". Os apelidos de cada shopping ficam em Shoppings e escala.'));
    } else if (/^cmd\./.test(m.chave)) {
      tt.appendChild(el('b', null, 'Resposta de comando'));
      tt.appendChild(el('div', 'pbot-sub', 'Comandos "ixc ..." no grupo de automação' + (m.exemplo ? ' · exemplo: ' + m.exemplo : '')));
    } else {
      tt.appendChild(el('b', null, 'Enviada automaticamente'));
      tt.appendChild(el('div', 'pbot-sub', m.titulo + ' (workflow ' + m.wf + ')'));
    }
    if (alvo || !m.exemplo || /^cmd\./.test(m.chave)) return caixa;
    caixa.appendChild(el('div', 'pbot-pq-nota', 'Exemplo: ' + m.exemplo));
    return caixa;
  }

  function preVisualizacao(m, texto) {
    var wa = el('div', 'pbot-wa');
    var cab = porChave('escala.cabecalho');
    var perg = m.exemplo || (/^setor\./.test(m.chave) ? 'algum n2 disponível?' : '');
    var deGrupo = /^(escala|setor|cmd)\./.test(m.chave);
    if (deGrupo && perg) {
      var q = el('div', 'pbot-wa-q'); q.appendChild(el('small', null, 'Fulano (N1)')); q.appendChild(el('span', null, perg)); wa.appendChild(q);
    }
    var bolha = el('div', 'pbot-wa-bolha');
    var html = '';
    if (deGrupo && perg) html += '<div class="pbot-wa-cit">Fulano: ' + esc(perg) + '</div>';
    if (/^(escala|setor)\./.test(m.chave) && m.chave !== 'escala.cabecalho' && cab) html += whats(textoAtual(cab)) + '\n\n';
    var alvo = /^setor\.titulo\.(.+)$/.exec(m.chave);
    html += whats(texto, true);
    if (alvo) {   // completa a resposta de setor com 2 contatos de exemplo
      var ct = porChave('setor.contato'), sa = porChave('setor.status.atendendo'), sv = porChave('setor.status.volta_hoje');
      if (ct && sa && sv) {
        html += '\n' + whats(textoAtual(ct).replace('{status}', textoAtual(sa)));
        html += '\n' + whats(textoAtual(ct).replace('{nome}', 'Técnico B').replace('{status}', textoAtual(sv)).replace('{horario}', 'Seg–Sex 13:00–22:00').replace('{telefone}', '@5541999990002'));
      }
    }
    bolha.innerHTML = html.replace(/\n/g, '<br>') + '<div class="pbot-wa-hora">10:24</div>';   // texto escapado em esc()/whats()
    wa.appendChild(bolha);
    return wa;
  }

  function descartar() {
    if (!sujo) return true;
    if (window.confirm('Descartar a alteração que não foi salva?')) { sujo = false; return true; }
    return false;
  }

  function msgEditor() {
    var ed = $('pbot-msg-ed'); if (!ed) return;
    ed.textContent = '';
    sujo = false;
    editorDe = msgSel;
    if (msgSel === NOVA) { editorNova(ed, null); return; }
    var m = porChave(msgSel);
    if (!m) { ed.appendChild(el('div', 'pbot-vazio', 'Escolha uma mensagem na lista.')); return; }
    if (m.nova) { editorNova(ed, m); return; }
    var editar = pode('mensagens', 'editar');
    ed.appendChild(cabecalhoEditor(m));
    var meta = el('div', 'pbot-ed-meta');
    var mi = function (ic, t) { var s = el('span'); s.appendChild(el('i', 'ti ' + ic)); s.appendChild(document.createTextNode(' ' + t)); meta.appendChild(s); };
    mi('ti-git-branch', 'workflow ' + m.wf);
    mi('ti-key', m.chave);
    mi('ti-clock-edit', m.atualizado ? 'alterada ' + m.atualizado + (m.atualizado_por ? ' por ' + m.atualizado_por : '') + (m.personalizada ? '' : ' (voltou ao padrão)') : 'texto padrão do bot');
    ed.appendChild(meta);
    if (m.ativo === false) ed.appendChild(notaDesativada());
    ed.appendChild(blocoPerguntas(m));

    var cols = el('div', 'pbot-ed-cols');
    var esq = el('div');
    esq.appendChild(el('label', 'pbot-rot', 'Texto da mensagem'));
    var ta = el('textarea', 'pbot-ed-texto'); ta.readOnly = !editar; ta.value = textoAtual(m); ta.rows = Math.min(14, Math.max(3, textoAtual(m).split('\n').length + 1));
    ta.maxLength = 3000;
    esq.appendChild(ta);
    var vars = el('div', 'pbot-ed-vars');
    if (m.variaveis.length) {
      vars.appendChild(document.createTextNode(editar ? 'Variáveis (clique para inserir): ' : 'Variáveis: '));
      m.variaveis.forEach(function (v) {
        var c = el(editar ? 'button' : 'code', editar ? 'pbot-var-bt' : null, '{' + v + '}');
        if (editar) {
          c.type = 'button';
          c.addEventListener('click', function () {
            var a = ta.selectionStart || ta.value.length, b = ta.selectionEnd || a;
            ta.value = ta.value.slice(0, a) + '{' + v + '}' + ta.value.slice(b);
            ta.focus(); ta.selectionStart = ta.selectionEnd = a + v.length + 2;
            ta.dispatchEvent(new Event('input'));
          });
        }
        vars.appendChild(c);
      });
    } else vars.appendChild(document.createTextNode('Sem variáveis neste trecho.'));
    esq.appendChild(vars);
    var chk = el('div', 'pbot-ed-chk');
    esq.appendChild(chk);
    esq.appendChild(el('div', 'pbot-ed-fmt', 'WhatsApp: *negrito* · _itálico_ · ~riscado~ · emojis · quebra de linha = Enter'));
    var ret = el('div', 'pbot-retorno'); ret.id = 'pbot-ret-texto';
    if (editar) {
      var bts = el('div', 'pbot-ed-bts');
      var bSalvar = botao('pri', 'ti-device-floppy', 'Salvar'); bSalvar.disabled = true;
      var bRest = botao('', 'ti-arrow-back-up', 'Restaurar padrão'); bRest.disabled = !m.personalizada;
      var bHist = botao('', 'ti-history', 'Histórico');
      bts.appendChild(bSalvar); bts.appendChild(bRest); bts.appendChild(bHist);
      esq.appendChild(bts);
      bSalvar.addEventListener('click', function () {
        bSalvar.disabled = true;
        post('mensagem_salvar', { chave: m.chave, texto: ta.value }).then(function (j) {
          if (!j.ok) { aviso(ret, false, j.erro); bSalvar.disabled = false; return; }
          trocarMensagem(j.mensagem); sujo = false; msgLista();
          aviso($('pbot-ret-texto'), true, j.mensagem.personalizada ? 'Mensagem salva.' : 'Igual ao padrão: a mensagem segue o texto do bot.');
        });
      });
      bRest.addEventListener('click', function () {
        bRest.disabled = true;
        post('mensagem_restaurar', { chave: m.chave }).then(function (j) {
          if (!j.ok) { aviso(ret, false, j.erro); bRest.disabled = false; return; }
          trocarMensagem(j.mensagem); sujo = false; msgLista();
          aviso($('pbot-ret-texto'), true, 'Voltou ao texto padrão do bot.');
        });
      });
      bHist.addEventListener('click', function () { mostrarHistorico(m, esq, bHist); });
    } else if (pode('mensagens', 'ver')) {
      var bH = botao('', 'ti-history', 'Histórico'); esq.appendChild(el('div', 'pbot-ed-bts')).appendChild(bH);
      bH.addEventListener('click', function () { mostrarHistorico(m, esq, bH); });
    }
    esq.appendChild(ret);
    if (m.personalizada) {
      var orig = el('div', 'pbot-ed-orig'); orig.appendChild(document.createTextNode('Texto padrão do bot: ')); orig.appendChild(el('code', null, m.texto_padrao)); esq.appendChild(orig);
    }
    esq.appendChild(el('div', 'pbot-pq-nota', 'O texto salvo vale na próxima mensagem do bot. Desativar (no topo) deixa este trecho vazio; mensagem inteira vazia não é enviada (whatsapp-ixc 0.5.0).'));
    var dir = el('div');
    dir.appendChild(el('label', 'pbot-rot', 'Pré-visualização (valores de exemplo)'));
    var pv = preVisualizacao(m, textoAtual(m));
    dir.appendChild(pv);
    if (m.ativo === false) dir.classList.add('pbot-pv-off');
    cols.appendChild(esq); cols.appendChild(dir);
    ed.appendChild(cols);

    ta.addEventListener('input', function () {
      var atual = textoAtual(m);
      sujo = ta.value !== atual;
      if (bSalvar) bSalvar.disabled = !sujo;
      var novo = preVisualizacao(m, ta.value); pv.replaceWith(novo); pv = novo;
      var usadas = (ta.value.match(/\{([a-z_]+)\}/g) || []).map(function (x) { return x.slice(1, -1); });
      var estranhas = usadas.filter(function (v) { return m.variaveis.indexOf(v) < 0; });
      var sumiram = (m.texto_padrao.match(/\{([a-z_]+)\}/g) || []).map(function (x) { return x.slice(1, -1); }).filter(function (v) { return usadas.indexOf(v) < 0; });
      var msgs2 = [];
      if (!ta.value.trim()) msgs2.push('O texto não pode ficar vazio.');
      if (estranhas.length) msgs2.push('Variável desconhecida: {' + estranhas.join('}, {') + '} — não vai salvar.');
      if (sumiram.length) msgs2.push('Sem {' + sumiram.join('}, {') + '}: essa informação deixa de aparecer' + (sumiram.indexOf('telefone') >= 0 || sumiram.indexOf('marcados') >= 0 ? ' (e a pessoa não é marcada com @)' : '') + '.');
      chk.textContent = msgs2.join(' ');
      chk.className = 'pbot-ed-chk' + (msgs2.length ? (estranhas.length || !ta.value.trim() ? ' erro' : ' aviso') : '');
    });
  }

  function mostrarHistorico(m, onde, bt) {
    var velho = onde.querySelector('.pbot-hist'); if (velho) { velho.remove(); return; }
    bt.disabled = true;
    post('mensagem_historico', { chave: m.chave }).then(function (j) {
      bt.disabled = false;
      var h = el('div', 'pbot-hist');
      if (!j.ok) { h.appendChild(el('div', 'pbot-retorno erro', j.erro)); onde.appendChild(h); return; }
      if (!arr(j.historico).length) h.appendChild(el('div', 'pbot-pq-nota', 'Nenhuma alteração registrada.'));
      arr(j.historico).forEach(function (x) {
        var it = el('div', 'pbot-hist-it');
        it.appendChild(el('div', 'pbot-hist-q', x.quando + (x.quem ? ' · ' + x.quem : '')));
        it.appendChild(el('code', null, x.depois));
        h.appendChild(it);
      });
      onde.insertBefore(h, $('pbot-ret-texto'));
    });
  }

  // ---------------------------------------------------------------- 0.4.0: ativar/desativar e mensagens novas
  function notaDesativada() {
    var n = el('div', 'pbot-aviso pbot-msg-off');
    n.appendChild(el('i', 'ti ti-message-off'));
    n.appendChild(bloco(el('b', null, 'Desativada'), 'O bot não usa este texto: o trecho fica vazio. Se a mensagem inteira ficar vazia, ela não é enviada (whatsapp-ixc 0.5.0).'));
    return n;
  }
  /** Título + chave Ativa/Desativada (Mensagens > Editar; banco com as colunas da 0.4.0). */
  function cabecalhoEditor(m) {
    var h = el('div', 'pbot-ed-cab');
    h.appendChild(el('h3', 'pbot-ed-t', m.titulo));
    if (!(dados.mensagens && dados.mensagens.colunas040)) return h;
    var lado = el('div', 'pbot-ed-ativa');
    if (pode('mensagens', 'editar')) {
      var sw = el('button', 'pbot-sw' + (m.ativo !== false ? ' on' : '')); sw.type = 'button';
      sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', m.ativo !== false ? 'true' : 'false');
      sw.title = m.ativo !== false ? 'Ativa — clique para desativar' : 'Desativada — clique para ativar';
      sw.setAttribute('aria-label', sw.title);
      var rot = el('span', null, m.ativo !== false ? 'Ativa' : 'Desativada');
      sw.addEventListener('click', function () {
        if (sujo && !descartar()) return;
        sw.disabled = true;
        post('mensagem_ligar', { chave: m.chave, ativo: m.ativo === false }).then(function (j) {
          if (!j.ok) { sw.disabled = false; var r = $('pbot-ret-texto'); aviso(r, false, j.erro); return; }
          trocarMensagem(j.mensagem); sujo = false; msgLista();
          aviso($('pbot-ret-texto'), true, j.mensagem.ativo ? 'Mensagem ativada.' : 'Mensagem desativada.');
        });
      });
      lado.appendChild(rot); lado.appendChild(sw);
    } else lado.appendChild(m.ativo !== false ? pill('ativa', '#16a34a') : pill('desativada', '#64748b'));
    h.appendChild(lado);
    return h;
  }
  function msgsNovas() { return msgs().filter(function (m) { return m.nova; }); }
  /** Frase normalizada; com {shopping}, as partes em volta (0.4.1). */
  function normNova(f) {
    var m = String(f || '').split(/\{[^}]*\}/);
    if (m.length < 2) return normFrase(f);
    var a = normFrase(m[0]), b = normFrase(m.slice(1).join(' '));
    return ((a ? a + ' ' : '') + '{shopping}' + (b ? ' ' + b : '')).trim();
  }
  /**
   * Mensagem do grupo como o bot compara (whatsapp-ixc 0.5.0/0.6.2): normal e sem hífen ("Wi-Fi" também vale como "wifi").
   * Com {shopping}: as palavras antes e depois na ordem; o que fica no lugar é o shopping. @return false | {shopping: texto}
   */
  function bateFrase(txt, f) {
    var n = normNova(f); if (!n || normFrase(txt).length > 200) return false;
    var hs = [' ' + normFrase(txt) + ' ', ' ' + normFrase(String(txt).replace(/-/g, '')) + ' '];
    for (var i = 0; i < 2; i++) {
      var h = hs[i];
      if (n.indexOf('{shopping}') < 0) { if (h.indexOf(' ' + n + ' ') >= 0) return { shopping: null }; continue; }
      var p = n.split('{shopping}'), a = p[0].trim(), b = p[1].trim(), resto = h;
      if (a) { var k = h.indexOf(' ' + a + ' '); if (k < 0) continue; resto = h.slice(k + a.length + 1); }
      if (b) { var j = resto.indexOf(' ' + b + ' '); if (j < 0) continue; resto = resto.slice(0, j); }
      return { shopping: resto.trim() };
    }
    return false;
  }
  function vars() { return arr(dados && dados.variaveis); }
  function nomesVars() { return vars().map(function (v) { return v.nome; }); }
  function linhasFrases(t) { return String(t || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  /** Conferência das frases de uma mensagem nova (o servidor confere de novo). @return {erro, aviso} */
  function conferirNova(frases, chave) {
    var l = linhasFrases(frases), vistos = {};
    if (!l.length) return { erro: 'Escreva pelo menos uma frase.' };
    if (l.length > 10) return { erro: 'No máximo 10 frases.' };
    var ps = pergs() || [], avisos = [];
    for (var i = 0; i < l.length; i++) {
      var n = normNova(l[i]), vs = (l[i].match(/\{([^}]*)\}/g) || []);
      if (!normFrase(l[i])) return { erro: '"' + l[i] + '": escreva a frase.' };
      if (l[i].length > 80) return { erro: '"' + l[i] + '": máximo 80 caracteres.' };
      if (vs.some(function (v) { return v.slice(1, -1).trim().toLowerCase() !== 'shopping'; })) return { erro: '"' + l[i] + '": na frase só vale a variável {shopping}.' };
      if (vs.length > 1) return { erro: '"' + l[i] + '": use {shopping} uma vez só.' };
      if (n.replace('{shopping}', ' ').trim().split(/\s+/).filter(Boolean).length < 2) return { erro: '"' + l[i] + '": use pelo menos 2 palavras' + (vs.length ? ' além do {shopping}.' : '.') };
      if (vistos[n]) continue; vistos[n] = 1;
      var outra = msgsNovas().filter(function (m) { return m.chave !== chave && arr(m.frases).some(function (f) { return normNova(f) === n; }); })[0];
      if (outra) return { erro: '"' + l[i] + '" já aciona a mensagem "' + outra.titulo + '".' };
      var pq = ps.filter(function (p) { return normFrase(p.frase) === n; })[0];
      if (pq) return { erro: '"' + l[i] + '" já aciona ' + SETOR_TXT[pq.alvo] + ' (Perguntas).' };
      var par = ps.filter(function (p) { var o = normFrase(p.frase); return p.ativo && (n.indexOf(o) >= 0 || o.indexOf(n) >= 0); })[0];
      if (par) avisos.push('"' + l[i] + '" parece com "' + par.frase + '" (' + SETOR_TXT[par.alvo] + '): esta mensagem tem prioridade.');
      if (/-/.test(l[i])) avisos.push('Dica: escreva "' + l[i].replace(/-/g, '') + '" (sem hífen): assim vale para quem escreve com ou sem hífen.');
    }
    return avisos.length ? { aviso: avisos[0] } : {};
  }
  /** Qual mensagem nova ativa uma mensagem do grupo aciona (mesma regra do bot). */
  function testarNova(txt, grupoRecados) {
    return msgsNovas().filter(function (m) {
      return m.ativo !== false && (m.grupos !== 'recados' || grupoRecados) && arr(m.frases).some(function (f) { return bateFrase(txt, f); });
    })[0] || null;
  }
  /** Texto da mensagem nova com os valores (como o bot): {shopping} = exemplo; variável desativada = vazio (linha só com ela some). */
  /** Valor da variável criada para um shopping (chave EMPRESA:ID); por shopping sem valor = padrão. */
  function valorVar(v, chaveSh) {
    if (v.ativo === false) return '';
    if (v.tipo === 'shopping') { var vs = v.valores || {}; return chaveSh && vs[chaveSh] !== undefined ? vs[chaveSh] : (v.valor || ''); }
    return v.valor;
  }
  function chaveDoShopping(nome) {
    var l = arr(dados.shoppings_lista).filter(function (x) { return x.nome === nome; })[0];
    return l ? l.chave : null;
  }
  function preencherNova(texto, shopping) {
    var V = {}, ch = shopping !== undefined ? chaveDoShopping(shopping) : null;
    vars().forEach(function (v) { V[v.nome] = valorVar(v, ch); });
    if (shopping !== undefined) V.shopping = shopping;
    return String(texto || '').split('\n').map(function (l) {
      var ks = (l.match(/\{([a-z_]+)\}/g) || []).map(function (x) { return x.slice(1, -1); }).filter(function (k) { return k in V; });
      if (ks.length && ks.every(function (k) { return V[k] === ''; }) && !/[\p{L}\p{N}]/u.test(l.replace(/\{[a-z_]+\}/g, ''))) return null;
      var out = l.replace(/\{([a-z_]+)\}/g, function (x, k) { return k in V ? V[k] : x; });
      return ks.some(function (k) { return V[k] === ''; }) ? out.replace(/[\s—·:-]+$/u, '') : out;   // igual ao M() do bot
    }).filter(function (l) { return l !== null; }).join('\n');
  }
  /** 0.6.4: endereço da figurinha gravada (prévia); v muda quando a imagem muda. */
  function urlFigurinha(m) {
    return API + (API.indexOf('?') >= 0 ? '&' : '?') + 'acao=figurinha&chave=' + encodeURIComponent(m.chave) + '&v=' + encodeURIComponent(m.figurinha ? m.figurinha.v : '');
  }
  function bolhaFigurinha(src) {
    var b = el('div', 'pbot-wa-fig'); var im = el('img'); im.src = src; im.alt = 'figurinha'; b.appendChild(im);
    b.appendChild(el('div', 'pbot-wa-hora', '10:24')); return b;
  }
  function preVisualizacaoNova(frases, texto, fig) {
    var wa = el('div', 'pbot-wa');
    var perg = (linhasFrases(frases)[0] || 'frase que aciona').replace(/\{[^}]*\}/, 'jockey');
    var q = el('div', 'pbot-wa-q'); q.appendChild(el('small', null, 'Fulano (N1)')); q.appendChild(el('span', null, perg)); wa.appendChild(q);
    var bolha = el('div', 'pbot-wa-bolha'), cab = porChave('escala.cabecalho');
    var html = '<div class="pbot-wa-cit">Fulano: ' + esc(perg) + '</div>';
    if (cab && cab.ativo !== false) html += whats(textoAtual(cab)) + '\n\n';
    var temSh = linhasFrases(frases).some(function (f) { return /\{[^}]*\}/.test(f); });
    var exSh = (arr(dados.shoppings_lista).filter(function (x) { return /jockey/i.test(x.nome); })[0] || arr(dados.shoppings_lista)[0] || { nome: 'Jockey Plaza' }).nome;
    html += esc(preencherNova(texto || '…', temSh ? exSh : undefined)).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|[\s(])_([^_\n]+)_/g, '$1<i>$2</i>').replace(/~([^~\n]+)~/g, '<s>$1</s>');
    bolha.innerHTML = html.replace(/\n/g, '<br>') + '<div class="pbot-wa-hora">10:24</div>';   // texto escapado em esc()/whats()
    if (fig && fig.src && fig.ordem === 'antes') wa.appendChild(bolhaFigurinha(fig.src));   // 0.6.4
    wa.appendChild(bolha);
    if (fig && fig.src && fig.ordem !== 'antes') wa.appendChild(bolhaFigurinha(fig.src));
    if (temSh) wa.appendChild(el('div', 'pbot-pq-nota', 'Exemplo com "jockey". Sem shopping reconhecido na pergunta, o bot responde uma vez para cada shopping.'));
    return wa;
  }

  /** Editor de mensagem nova (m = null: formulário de criação). */
  function editorNova(ed, m) {
    var editar = pode('mensagens', 'editar');
    if (m) ed.appendChild(cabecalhoEditor(m)); else ed.appendChild(el('h3', 'pbot-ed-t', 'Nova mensagem'));
    var meta = el('div', 'pbot-ed-meta');
    var mi = function (ic, t) { var s2 = el('span'); s2.appendChild(el('i', 'ti ' + ic)); s2.appendChild(document.createTextNode(' ' + t)); meta.appendChild(s2); };
    mi('ti-message-plus', 'resposta automática no grupo');
    if (m) {
      mi('ti-key', m.chave);
      mi('ti-user', 'criada ' + m.criado_em + (m.criado_por ? ' por ' + m.criado_por : ''));
      if (m.atualizado) mi('ti-clock-edit', 'alterada ' + m.atualizado + (m.atualizado_por ? ' por ' + m.atualizado_por : ''));
    }
    ed.appendChild(meta);
    if (m && m.ativo === false) ed.appendChild(notaDesativada());

    var cols = el('div', 'pbot-ed-cols');
    var esq = el('div'), dir = el('div');
    var campo = function (rot, elem, ajuda) { esq.appendChild(el('label', 'pbot-rot', rot)); esq.appendChild(elem); if (ajuda) esq.appendChild(el('div', 'pbot-pq-nota', ajuda)); return elem; };
    var iNome = campo('Nome (só aparece no painel)', el('input', 'form-control'));
    iNome.maxLength = 80; iNome.placeholder = 'ex.: Senha do wi-fi do Jockey'; iNome.value = m ? m.titulo : ''; iNome.readOnly = !editar;
    var iFr = campo('Quando responder: o que a pessoa escreve no grupo (uma frase por linha, até 10)', el('textarea', 'pbot-ed-texto pbot-nv-frases'),
      'Vale em qualquer parte da mensagem, com as palavras inteiras e nessa ordem; acento, maiúscula e "?" não importam. Mínimo 2 palavras. Mensagem com mais de 200 caracteres não aciona. Use {shopping} no lugar do nome do shopping (ex.: "qual a holding do {shopping}"): vale para qualquer shopping ou apelido; sem shopping reconhecido, responde para todos.');
    iFr.rows = 3; iFr.placeholder = 'qual a senha do wifi do jockey\nsenha wifi jockey'; iFr.value = m ? arr(m.frases).join('\n') : ''; iFr.readOnly = !editar;
    var iGr = el('select', 'form-select pbot-pq-grupos'); iGr.disabled = !editar;
    [['todos', 'Em todos os grupos do bot'], ['recados', 'Só no grupo Recados']].forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if ((m ? m.grupos : 'todos') === o[0]) op.selected = true; iGr.appendChild(op); });
    campo('Onde', iGr);
    var iTx = campo('Texto da resposta', el('textarea', 'pbot-ed-texto'));
    iTx.maxLength = 3000; iTx.rows = 6; iTx.value = m ? m.texto_padrao : ''; iTx.readOnly = !editar;
    // 0.4.1: variáveis (clique para inserir)
    var vBox = el('div', 'pbot-ed-vars');
    var temShF = function () { return linhasFrases(iFr.value).some(function (f) { return /\{[^}]*\}/.test(f); }); };
    var desenharVars = function () {
      vBox.textContent = '';
      var lista = (linhasFrases(iFr.value).some(function (f) { return /\{[^}]*\}/.test(f); }) ? ['shopping'] : []).concat(nomesVars());
      if (!lista.length) { vBox.appendChild(document.createTextNode('Sem variáveis: crie na aba Variáveis (e use {shopping} na frase para ter {shopping} no texto).')); return; }
      vBox.appendChild(document.createTextNode(editar ? 'Variáveis (clique para inserir): ' : 'Variáveis: '));
      lista.forEach(function (v) {
        var c = el(editar ? 'button' : 'code', editar ? 'pbot-var-bt' : null, '{' + v + '}');
        var info = vars().filter(function (x) { return x.nome === v; })[0];
        c.title = v === 'shopping' ? 'nome do shopping da pergunta' : (info ? (info.ativo === false ? '(desativada) ' : '') + (info.tipo === 'shopping' ? 'um valor por shopping' + (temShF() ? '' : ' — sem {shopping} na frase usa o padrão') : info.valor) : '');
        if (editar) c.type = 'button', c.addEventListener('click', function () {
          var a = iTx.selectionStart || iTx.value.length, b = iTx.selectionEnd || a;
          iTx.value = iTx.value.slice(0, a) + '{' + v + '}' + iTx.value.slice(b); iTx.focus(); iTx.selectionStart = iTx.selectionEnd = a + v.length + 2;
          iTx.dispatchEvent(new Event('input'));
        });
        vBox.appendChild(c);
      });
    };
    esq.appendChild(vBox); desenharVars();
    esq.appendChild(el('div', 'pbot-ed-fmt', 'WhatsApp: *negrito* · _itálico_ · ~riscado~ · emojis · quebra de linha = Enter · telefone (dd) nnnnn-nnnn vira @'));
    var ret = el('div', 'pbot-retorno'); ret.id = 'pbot-ret-texto';
    var mudou = function () {};   // definida no fim (a figurinha chama ao trocar o arquivo)
    // 0.6.4: figurinha (uma por mensagem; PNG/JPG/WebP, o servidor converte para WebP 512x512)
    var figAtual = m && m.figurinha ? m.figurinha : null;
    var figSt = { arquivo: null, local: null, remover: false };
    var figTab = !(dados.mensagens && dados.mensagens.figurinhas === false), figPhp = !(dados.mensagens && dados.mensagens.figurinha_suportada === false);
    var iOrd = el('select', 'form-select pbot-fig-ordem'); iOrd.disabled = !editar;
    [['depois', 'Depois do texto'], ['antes', 'Antes do texto']].forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if ((figAtual ? figAtual.ordem : 'depois') === o[0]) op.selected = true; iOrd.appendChild(op); });
    var figImg = el('div', 'pbot-fig-img'), figInfo = el('div', 'pbot-fig-info'), ordLin = el('div', 'pbot-fig-ordlin');
    var figIn = null, figRm = null;
    var figTem = function () { return !!(figSt.arquivo || (figAtual && !figSt.remover)); };
    var figPrev = function () { var src = figSt.local || (figAtual && !figSt.remover ? urlFigurinha(m) : null); return src ? { src: src, ordem: iOrd.value } : null; };
    var figDesenhar = function () {
      figImg.textContent = '';
      var p = figPrev();
      if (p) { var im = el('img'); im.src = p.src; im.alt = 'figurinha'; figImg.appendChild(im); } else figImg.appendChild(el('i', 'ti ti-sticker'));
      figInfo.textContent = figSt.arquivo ? 'Nova: ' + figSt.arquivo.nome + ' (vira figurinha 512×512 ao salvar)'
        : figAtual && figSt.remover ? 'A figurinha será removida ao salvar.'
        : figAtual ? (figAtual.nome || 'figurinha') + ' · ' + Math.max(1, Math.round(figAtual.bytes / 1024)) + ' KB' + (figAtual.atualizado ? ' · ' + figAtual.atualizado + (figAtual.atualizado_por ? ' por ' + figAtual.atualizado_por : '') : '')
        : 'Sem figurinha.';
      ordLin.hidden = !figTem();
    };
    if (figTab || figAtual) {
      esq.appendChild(el('label', 'pbot-rot', 'Figurinha (opcional)'));
      var figBox = el('div', 'pbot-fig'), figLado = el('div', 'pbot-fig-lado');
      figBox.appendChild(figImg);
      figLado.appendChild(figInfo);
      if (editar && figTab && figPhp) {
        figIn = el('input', 'form-control'); figIn.type = 'file'; figIn.accept = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';
        figIn.addEventListener('change', function () {
          var f = figIn.files && figIn.files[0]; figSt.arquivo = null; figSt.local = null;
          if (!f) { mudou(); return; }
          if (!/\.(png|jpe?g|webp)$/i.test(f.name) && !/^image\/(png|jpeg|webp)$/.test(f.type || '')) { figIn.value = ''; aviso(ret, false, 'Use uma imagem PNG, JPG ou WebP.'); mudou(); return; }
          if (f.size > 5242880) { figIn.value = ''; aviso(ret, false, 'A imagem tem ' + (f.size / 1048576).toFixed(1).replace('.', ',') + ' MB; o limite é 5 MB.'); mudou(); return; }
          var fr = new FileReader();
          fr.onload = function () {
            var u = String(fr.result), i = u.indexOf(',');
            figSt.arquivo = { nome: f.name, base64: u.slice(i + 1) }; figSt.local = u; figSt.remover = false;
            if (figRm) figRm.querySelector('input').checked = false;
            aviso(ret, true, ''); mudou();
          };
          fr.readAsDataURL(f);
        });
        figLado.appendChild(figIn);
        if (figAtual) {
          figRm = el('label', 'pbot-multi-it'); var rc = el('input'); rc.type = 'checkbox';
          rc.addEventListener('change', function () { figSt.remover = rc.checked; if (rc.checked) { figIn.value = ''; figSt.arquivo = null; figSt.local = null; } mudou(); });
          figRm.appendChild(rc); figRm.appendChild(document.createTextNode(' Remover a figurinha')); figLado.appendChild(figRm);
        }
      }
      ordLin.appendChild(el('span', null, 'Enviar ')); ordLin.appendChild(iOrd); figLado.appendChild(ordLin);
      figBox.appendChild(figLado);
      esq.appendChild(figBox);
      esq.appendChild(el('div', 'pbot-pq-nota', !figTab ? 'Para anexar figurinha, rode no banco do bot o painelbot/sql/01-mensagens-perguntas.sql desta versão.'
        : !figPhp ? 'O PHP deste servidor está sem suporte a WebP (php-gd): não dá para anexar figurinha.'
        : 'PNG, JPG ou WebP parado, até 5 MB. O painel converte para figurinha do WhatsApp (512×512, fundo transparente). Ela vai numa mensagem separada, antes ou depois do texto (whatsapp-ixc 0.6.13).'));
      iOrd.addEventListener('change', function () { mudou(); });
    } else if (editar) esq.appendChild(el('div', 'pbot-pq-nota', 'Para anexar figurinha, rode no banco do bot o painelbot/sql/01-mensagens-perguntas.sql desta versão.'));
    figDesenhar();
    var chk = el('div', 'pbot-ed-chk'); esq.appendChild(chk);
    var bSalvar = null;
    if (editar) {
      var bts = el('div', 'pbot-ed-bts');
      bSalvar = botao('pri', 'ti-device-floppy', m ? 'Salvar' : 'Criar mensagem'); bSalvar.disabled = true;
      bts.appendChild(bSalvar);
      if (!m) {
        var bCanc = botao('', null, 'Cancelar');
        bCanc.addEventListener('click', function () { if (!descartar()) return; sujo = false; msgSel = null; msgLista(); });
        bts.appendChild(bCanc);
      }
      if (m) { var bH = botao('', 'ti-history', 'Histórico'); bH.addEventListener('click', function () { mostrarHistorico(m, esq, bH); }); bts.appendChild(bH); }
      if (m && pode('mensagens', 'excluir')) {
        var bEx = botao('perigo', 'ti-trash', 'Excluir');
        bEx.addEventListener('click', function () {
          if (!bEx.classList.contains('confirmar')) { bEx.classList.add('confirmar'); bEx.appendChild(document.createTextNode(' — confirmar?')); return; }
          bEx.disabled = true;
          post('mensagem_excluir', { chave: m.chave }).then(function (j) {
            if (!j.ok) { aviso(ret, false, j.erro); bEx.disabled = false; return; }
            var l = msgs(); for (var i = 0; i < l.length; i++) if (l[i].chave === m.chave) { l.splice(i, 1); break; }
            sujo = false; msgSel = null; msgLista();
            aviso($('pbot-ret-texto'), true, 'Mensagem "' + m.titulo + '" excluída.');
          });
        });
        bts.appendChild(bEx);
      }
      esq.appendChild(bts);
      bSalvar.addEventListener('click', function () {
        var c = conferirNova(iFr.value, m ? m.chave : '');
        if (c.erro) { aviso(ret, false, c.erro); return; }
        bSalvar.disabled = true;
        var corpo = { titulo: iNome.value, texto: iTx.value, frases: linhasFrases(iFr.value), grupos: iGr.value };
        if (m) corpo.chave = m.chave;
        if (figTab) corpo.figurinha = { arquivo: figSt.arquivo, remover: figSt.remover, ordem: iOrd.value };   // 0.6.4
        post(m ? 'mensagem_editar_nova' : 'mensagem_nova', corpo).then(function (j) {
          if (!j.ok) { aviso(ret, false, j.erro); bSalvar.disabled = false; return; }
          if (m) trocarMensagem(j.mensagem); else dados.mensagens.itens.unshift(j.mensagem);
          sujo = false; msgSel = j.mensagem.chave; if (!m) msgFiltro = 'todas'; msgLista();
          aviso($('pbot-ret-texto'), true, (m ? 'Mensagem salva.' : 'Mensagem criada. Ela responde no WhatsApp com o whatsapp-ixc 0.5.0.') + (j.mensagem.figurinha ? ' A figurinha sai com o whatsapp-ixc 0.6.13.' : ''));
        });
      });
    } else if (m && pode('mensagens', 'ver')) {
      var bH2 = botao('', 'ti-history', 'Histórico'); esq.appendChild(el('div', 'pbot-ed-bts')).appendChild(bH2);
      bH2.addEventListener('click', function () { mostrarHistorico(m, esq, bH2); });
    }
    esq.appendChild(ret);
    // teste
    var teste = el('div', 'pbot-pq-teste');
    teste.appendChild(el('i', 'ti ti-flask'));
    var tIn = el('input', 'form-control'); tIn.type = 'text'; tIn.maxLength = 300; tIn.placeholder = 'Teste uma mensagem do grupo: ex. "bom dia, qual a senha do wifi do jockey?"';
    var tRes = el('span', 'pbot-pq-res');
    var testar = function () {
      if (!tIn.value.trim()) { tRes.textContent = ''; tRes.className = 'pbot-pq-res'; return; }
      var l = linhasFrases(iFr.value);
      var esta = null; l.some(function (f) { esta = bateFrase(tIn.value, f); return !!esta; });
      var outra = testarNova(tIn.value, true);
      if (esta) {
        tRes.textContent = 'aciona esta mensagem' + (esta.shopping !== null ? (esta.shopping ? ' · shopping: "' + esta.shopping + '" (o bot confere nos nomes e apelidos; sem shopping reconhecido, responde todos)' : ' · sem shopping: responde todos') : '') + (iGr.value === 'recados' ? ' (só no Recados)' : '');
        tRes.className = 'pbot-pq-res ok';
      }
      else if (outra && (!m || outra.chave !== m.chave)) { tRes.textContent = 'aciona outra: "' + outra.titulo + '"'; tRes.className = 'pbot-pq-res nao'; }
      else { tRes.textContent = 'não aciona esta mensagem'; tRes.className = 'pbot-pq-res nao'; }
    };
    tIn.addEventListener('input', testar);
    teste.appendChild(tIn); teste.appendChild(tRes);
    esq.appendChild(teste);
    esq.appendChild(el('div', 'pbot-pq-nota', 'Tem prioridade sobre as respostas de escala e de setor. Vale no WhatsApp com o whatsapp-ixc 0.5.0.'));
    dir.appendChild(el('label', 'pbot-rot', 'Pré-visualização'));
    var pv = preVisualizacaoNova(iFr.value, iTx.value, figPrev());
    dir.appendChild(pv);
    if (m && m.ativo === false) dir.classList.add('pbot-pv-off');
    cols.appendChild(esq); cols.appendChild(dir);
    ed.appendChild(cols);
    var mudou = function () {
      var orig = m ? [m.titulo, arr(m.frases).join('\n'), m.grupos, m.texto_padrao, '|' + (figAtual ? figAtual.ordem : '')] : ['', '', 'todos', '', '|'];
      var agora = [iNome.value.trim(), linhasFrases(iFr.value).join('\n'), iGr.value, iTx.value.replace(/\s+$/, ''),
        (figSt.arquivo ? 'nova' : figAtual && figSt.remover ? 'remover' : '') + '|' + (figTem() ? iOrd.value : '')];   // 0.6.4
      sujo = agora.some(function (v, i) { return v !== orig[i]; }) && (m !== null || agora[0] + agora[1] + agora[3] !== '');
      var c = iFr.value.trim() ? conferirNova(iFr.value, m ? m.chave : '') : {};
      var temSh = linhasFrases(iFr.value).some(function (f2) { return /\{[^}]*\}/.test(f2); });
      var usadas = (iTx.value.match(/\{([a-z_]+)\}/g) || []).map(function (x2) { return x2.slice(1, -1); });
      var desconh = usadas.filter(function (v) { return v === 'shopping' ? !temSh : nomesVars().indexOf(v) < 0; });
      var falta = !iNome.value.trim() ? 'Falta o nome.' : !linhasFrases(iFr.value).length ? 'Falta pelo menos uma frase.' : !iTx.value.trim() ? 'Falta o texto.'
        : desconh.indexOf('shopping') >= 0 ? 'Para usar {shopping} no texto, coloque {shopping} na frase.'
        : desconh.length ? 'Variável que não existe: {' + desconh.join('}, {') + '} — crie na aba Variáveis.' : '';
      desenharVars();
      chk.textContent = c.erro || falta || c.aviso || '';
      chk.className = 'pbot-ed-chk' + (c.erro || falta ? ' erro' : c.aviso ? ' aviso' : '');
      if (bSalvar) bSalvar.disabled = !sujo || !!(c.erro || falta);
      figDesenhar();   // 0.6.4
      var novo = preVisualizacaoNova(iFr.value, iTx.value, figPrev()); pv.replaceWith(novo); pv = novo;
      testar();
    };
    [iNome, iFr, iTx].forEach(function (x) { x.addEventListener('input', mudou); });
    iGr.addEventListener('change', mudou);
    if (!m && editar) iNome.focus();
  }

  // ---------------------------------------------------------------- 0.4.1: aba Variáveis
  var varEditando = null;   // null = sem formulário; '' = nova; 'nome' = editando
  var varAbertas = {};      // 0.6.2: nome -> linha expandida (o padrão é recolhida)
  function variaveis() {
    var t = $('pbot-variaveis'); if (!t) return;
    var podeE = pode('mensagens', 'editar'), podeX = pode('mensagens', 'excluir');
    var sem040 = dados.mensagens && dados.mensagens.colunas040 === false;
    barra('pbot-variaveis', 'Nova variável', podeE && !sem040 ? function () { varEditando = ''; formVariavel(); } : null);
    var ret = $('pbot-var-ret');
    if (!ret) { ret = el('div', 'pbot-retorno'); ret.id = 'pbot-var-ret'; t.parentNode.parentNode.insertBefore(ret, t.parentNode); }
    tabelaPag(t, ['Variável', 'Tipo', 'Valor', 'Descrição', 'Usada em', 'Situação', ''], vars(), function (v) {
      var sit;
      if (podeE) {
        sit = el('button', 'pbot-sw' + (v.ativo !== false ? ' on' : '')); sit.type = 'button';
        sit.setAttribute('role', 'switch'); sit.setAttribute('aria-checked', v.ativo !== false ? 'true' : 'false');
        sit.title = v.ativo !== false ? 'Ativa — clique para desativar (o trecho fica vazio nas mensagens)' : 'Desativada — clique para ativar';
        sit.setAttribute('aria-label', sit.title);
        sit.addEventListener('click', function () {
          sit.disabled = true;
          post('variavel_ligar', { nome: v.nome, ativo: v.ativo === false }).then(function (j) {
            if (!j.ok) { aviso($('pbot-var-ret'), false, j.erro); sit.disabled = false; return; }
            trocarVariavel(j.variavel); variaveis(); aviso($('pbot-var-ret'), true, '{' + v.nome + '} ' + (j.variavel.ativo ? 'ativada.' : 'desativada.'));
          });
        });
      } else sit = v.ativo !== false ? pill('ativa', '#16a34a') : pill('desativada', '#64748b');
      var aberta = !!varAbertas[v.nome];
      var nome = el('button', 'pbot-var-alternar'); nome.type = 'button';
      nome.setAttribute('aria-expanded', aberta ? 'true' : 'false');
      nome.title = aberta ? 'Recolher' : 'Expandir';
      nome.appendChild(el('i', 'ti ' + (aberta ? 'ti-chevron-down' : 'ti-chevron-right')));
      nome.appendChild(el('code', 'pbot-var-nome', '{' + v.nome + '}'));
      var nVals = Object.keys(v.valores || {}).length;
      var cheio = v.tipo === 'shopping'
        ? Object.keys(v.valores || {}).map(function (k) { var l = arr(dados.shoppings_lista).filter(function (x) { return x.chave === k; })[0]; return (l ? l.nome : k) + ': ' + v.valores[k]; }).concat(v.valor ? ['(outros): ' + v.valor] : []).join('\n')
        : v.valor;
      var val = aberta ? el('div', 'pbot-var-valor', cheio)
        : el('div', 'pbot-var-resumo', v.tipo === 'shopping' ? nVals + (nVals === 1 ? ' valor' : ' valores') + ' · clique para ver' : facCorta(cheio, 60));
      var tipo = v.tipo === 'shopping' ? pill('por shopping (' + nVals + ')', '#0891b2') : pill('fixo', '#64748b');
      var usos = arr(v.usos).length ? arr(v.usos).map(function (u) { return u.titulo; }).join(', ') : '—';
      var ac = acoesLinha(podeE, podeX, function () { varEditando = v.nome; formVariavel(); }, function (bx) {
        post('variavel_excluir', { nome: v.nome }).then(function (j) {
          if (!j.ok) { aviso($('pbot-var-ret'), false, j.erro); bx.disabled = false; bx.classList.remove('confirmar'); bx.lastChild.remove(); return; }
          dados.variaveis = vars().filter(function (x) { return x.nome !== v.nome; }); variaveis(); aviso($('pbot-var-ret'), true, '{' + v.nome + '} excluída.');
        });
      }, '{' + v.nome + '}');
      return [nome, tipo, val, v.descricao || '', usos, sit, ac];
    }, sem040 ? 'Rode o painelbot/sql/01-mensagens-perguntas.sql da 0.4.0 no banco do bot.' : 'Nenhuma variável. Crie com "Nova variável" e use {nome} no texto das mensagens novas.',
    function (pagina) {   // a linha inteira expande/recolhe (menos a chave de situação, editar e excluir)
      var linhas = t.querySelectorAll('tbody tr');
      pagina.forEach(function (v, i) {
        linhas[i].className = 'pbot-linha-botao' + (varAbertas[v.nome] ? ' aberta' : '');
        linhas[i].addEventListener('click', function (ev) {
          var c = ev.target.closest('button, a, input, select');
          if (c && !c.classList.contains('pbot-var-alternar')) return;
          if (!c && window.getSelection && String(window.getSelection())) return;   // selecionando texto para copiar
          varAbertas[v.nome] = !varAbertas[v.nome];
          variaveis();
          if (c) { var b = t.querySelectorAll('.pbot-var-alternar')[i]; if (b) b.focus(); }
        });
      });
    });
    if (varEditando === null) { var f0 = $('pbot-var-form'); if (f0) f0.textContent = ''; }
  }
  // ---- 0.4.2: variáveis do bot
  var varBotEditando = null;
  function varsBot() { return arr(dados && dados.variaveis_bot); }
  function aplicarExemplosBot() { varsBot().forEach(function (v) { EXEMPLO[v.nome] = v.ativo === false ? '' : v.exemplo; }); }
  function trocarVarBot(v) { var l = varsBot(); for (var i = 0; i < l.length; i++) if (l[i].nome === v.nome) { l[i] = v; break; } aplicarExemplosBot(); }
  function variaveisBot() {
    var t = $('pbot-variaveis-bot'); if (!t) return;
    var podeE = pode('mensagens', 'editar') && !(dados.mensagens && dados.mensagens.colunas040 === false);
    var ret = $('pbot-varbot-ret');
    if (!ret) { ret = el('div', 'pbot-retorno'); ret.id = 'pbot-varbot-ret'; t.parentNode.parentNode.insertBefore(ret, t.parentNode); }
    tabelaPag(t, ['Variável', 'O que traz', 'Exemplo', 'Usada em', 'Situação', ''], varsBot(), function (v) {
      var sit;
      if (podeE) {
        sit = el('button', 'pbot-sw' + (v.ativo !== false ? ' on' : '')); sit.type = 'button';
        sit.setAttribute('role', 'switch'); sit.setAttribute('aria-checked', v.ativo !== false ? 'true' : 'false');
        sit.title = v.ativo !== false ? 'Ativa — clique para desativar (fica vazia em todas as mensagens do bot)' : 'Desativada — clique para ativar';
        sit.setAttribute('aria-label', sit.title);
        sit.addEventListener('click', function () {
          if (v.ativo !== false && (v.nome === 'marcados' || v.nome === 'telefone') && !window.confirm('Sem {' + v.nome + '} ninguém é marcado com @ nas mensagens do bot. Desativar mesmo?')) return;
          sit.disabled = true;
          post('varbot_ligar', { nome: v.nome, ativo: v.ativo === false }).then(function (j) {
            if (!j.ok) { aviso($('pbot-varbot-ret'), false, j.erro); sit.disabled = false; return; }
            trocarVarBot(j.variavel); variaveisBot(); aviso($('pbot-varbot-ret'), true, '{' + v.nome + '} ' + (j.variavel.ativo ? 'ativada.' : 'desativada: fica vazia nas mensagens do bot.'));
          });
        });
      } else sit = v.ativo !== false ? pill('ativa', '#16a34a') : pill('desativada', '#64748b');
      var nome = el('code', 'pbot-var-nome', '{' + v.nome + '}');
      var desc = el('div'); desc.appendChild(document.createTextNode(v.descricao)); if (v.alterada) desc.appendChild(el('span', 'pbot-tag pers', 'alterada'));
      var usos = arr(v.mensagens).length ? arr(v.mensagens).length + ': ' + arr(v.mensagens).map(function (u) { return u.titulo; }).join(' · ') : '—';
      var ac = el('div', 'pbot-acoes-linha');
      if (podeE) {
        var be = botao('ico', 'ti-pencil', null, 'Editar descrição e exemplo de {' + v.nome + '}');
        be.addEventListener('click', function () { varBotEditando = v.nome; formVarBot(); });
        ac.appendChild(be);
        if (v.alterada) {
          var br = botao('ico', 'ti-arrow-back-up', null, 'Restaurar o padrão de {' + v.nome + '}');
          br.addEventListener('click', function () {
            br.disabled = true;
            post('varbot_restaurar', { nome: v.nome }).then(function (j) {
              if (!j.ok) { aviso($('pbot-varbot-ret'), false, j.erro); br.disabled = false; return; }
              trocarVarBot(j.variavel); variaveisBot(); aviso($('pbot-varbot-ret'), true, '{' + v.nome + '} voltou ao padrão.');
            });
          });
          ac.appendChild(br);
        }
      }
      return [nome, desc, el('code', null, v.exemplo), el('div', 'pbot-var-valor', usos), sit, ac];
    }, 'Rode o painelbot/sql/01-mensagens-perguntas.sql da 0.4.0 no banco do bot.');
    if (varBotEditando === null) { var f0 = $('pbot-varbot-form'); if (f0) f0.textContent = ''; }
  }
  function formVarBot() {
    var box = $('pbot-varbot-form'); if (!box) return;
    box.textContent = '';
    var v = varsBot().filter(function (x) { return x.nome === varBotEditando; })[0]; if (!v) return;
    var f = el('div', 'pbot-form pbot-var-f');
    f.appendChild(el('h4', null, 'Variável do bot {' + v.nome + '}'));
    f.appendChild(el('div', 'pbot-pq-nota', 'O valor é preenchido pelo bot na hora. Aqui muda só o que aparece no painel. Padrão: "' + v.descricao_padrao + '" / exemplo "' + v.exemplo_padrao + '".'));
    f.appendChild(el('label', 'pbot-rot', 'O que traz (descrição)'));
    var iD = el('input', 'form-control'); iD.maxLength = 120; iD.value = v.descricao; f.appendChild(iD);
    f.appendChild(el('label', 'pbot-rot', 'Exemplo (pré-visualização das mensagens)'));
    var iE = el('input', 'form-control'); iE.maxLength = 300; iE.value = v.exemplo; f.appendChild(iE);
    var r = el('div', 'pbot-retorno'), bts = el('div', 'pbot-ed-bts');
    var ok = botao('pri', 'ti-device-floppy', 'Salvar'), no = botao('', null, 'Cancelar');
    bts.appendChild(ok); bts.appendChild(no); f.appendChild(bts); f.appendChild(r);
    box.appendChild(f); iD.focus();
    no.addEventListener('click', function () { varBotEditando = null; box.textContent = ''; });
    ok.addEventListener('click', function () {
      ok.disabled = true;
      post('varbot_editar', { nome: v.nome, descricao: iD.value, exemplo: iE.value }).then(function (j) {
        ok.disabled = false;
        if (!j.ok) { aviso(r, false, j.erro); return; }
        trocarVarBot(j.variavel); varBotEditando = null; box.textContent = ''; variaveisBot();
        aviso($('pbot-varbot-ret'), true, '{' + v.nome + '} salva.');
      });
    });
  }
  function trocarVariavel(v) {
    var l = vars(); for (var i = 0; i < l.length; i++) if (l[i].nome === v.nome) { l[i] = v; return; }
    l.push(v); l.sort(function (a, b) { return a.nome < b.nome ? -1 : 1; }); dados.variaveis = l;
  }
  function formVariavel() {
    var box = $('pbot-var-form'); if (!box) return;
    box.textContent = '';
    var v = varEditando ? vars().filter(function (x) { return x.nome === varEditando; })[0] : null;
    var f = el('div', 'pbot-form pbot-var-f');
    f.appendChild(el('h4', null, v ? 'Editar {' + v.nome + '}' : 'Nova variável'));
    var lin = function (rot, e, ajuda) { f.appendChild(el('label', 'pbot-rot', rot)); f.appendChild(e); if (ajuda) f.appendChild(el('div', 'pbot-pq-nota', ajuda)); return e; };
    var iN = lin('Nome', el('input', 'form-control'), v ? 'O nome não muda (as mensagens usam {' + v.nome + '}). Para trocar, crie outra e ajuste as mensagens.' : 'Só letras minúsculas sem acento, números e _ (ex.: holding, senha_wifi). No texto: {nome}.');
    iN.maxLength = 30; iN.value = v ? v.nome : ''; iN.readOnly = !!v; iN.placeholder = 'holding';
    var iT = lin('Tipo', el('select', 'form-select pbot-pq-grupos'));
    [['fixo', 'Valor fixo (o mesmo em todas as respostas)'], ['shopping', 'Um valor para cada shopping']].forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if ((v ? v.tipo : 'fixo') === o[0]) op.selected = true; iT.appendChild(op); });
    var rotV = el('label', 'pbot-rot', 'Valor'); f.appendChild(rotV);
    var iV = el('textarea', 'pbot-ed-texto'); f.appendChild(iV);
    var ajV = el('div', 'pbot-pq-nota'); f.appendChild(ajV);
    iV.rows = 3; iV.maxLength = 1000; iV.value = v ? v.valor : '';
    // por shopping: um campo por shopping (agrupado pela base)
    var boxSh = el('div', 'pbot-var-shs'), inSh = {};
    var busca = el('input', 'form-control form-control-sm'); busca.placeholder = 'Filtrar shopping…'; busca.type = 'search';
    boxSh.appendChild(busca);
    var lista = el('div', 'pbot-var-shs-l'); boxSh.appendChild(lista);
    var emp0 = null;
    arr(dados.shoppings_lista).forEach(function (l) {
      if (l.empresa !== emp0) { emp0 = l.empresa; lista.appendChild(el('div', 'pbot-msg-grupo', l.empresa)); }
      var ln = el('div', 'pbot-var-sh'); ln.setAttribute('data-nome', norm(l.nome));
      ln.appendChild(el('span', null, l.nome));
      var inp = el('input', 'form-control form-control-sm'); inp.maxLength = 1000; inp.value = v && v.tipo === 'shopping' && v.valores ? (v.valores[l.chave] || '') : '';
      inSh[l.chave] = inp; ln.appendChild(inp); lista.appendChild(ln);
    });
    if (!arr(dados.shoppings_lista).length) lista.appendChild(el('div', 'pbot-pq-nota', 'Nenhum shopping cadastrado (Shoppings e escala).'));
    busca.addEventListener('input', function () { var q = norm(busca.value); Array.prototype.forEach.call(lista.querySelectorAll('.pbot-var-sh'), function (x) { x.hidden = q && x.getAttribute('data-nome').indexOf(q) < 0; }); });
    f.appendChild(boxSh);
    var trocarTipo = function () {
      var sh = iT.value === 'shopping';
      boxSh.hidden = !sh;
      rotV.textContent = sh ? 'Valor padrão (para os shoppings sem valor; pode ficar vazio)' : 'Valor';
      ajV.textContent = sh ? 'Use {nome} numa mensagem nova com {shopping} na frase: o bot usa o valor do shopping perguntado (sem valor = o padrão).'
        : 'Texto que entra no lugar de {nome}. Aceita *negrito*, emojis e quebra de linha; não aceita outra {variável}.';
    };
    iT.addEventListener('change', trocarTipo); trocarTipo();
    var iD = lin('Descrição (só no painel)', el('input', 'form-control')); iD.maxLength = 80; iD.value = v ? v.descricao : '';
    var r = el('div', 'pbot-retorno');
    var bts = el('div', 'pbot-ed-bts');
    var ok = botao('pri', 'ti-device-floppy', v ? 'Salvar' : 'Criar variável'), no = botao('', null, 'Cancelar');
    bts.appendChild(ok); bts.appendChild(no);
    if (v) { var bh = botao('', 'ti-history', 'Histórico'); bts.appendChild(bh); bh.addEventListener('click', function () { mostrarHistoricoVar(v.nome, f, bh); }); }
    f.appendChild(bts); f.appendChild(r);
    box.appendChild(f);
    (v ? iV : iN).focus();
    no.addEventListener('click', function () { varEditando = null; box.textContent = ''; });
    ok.addEventListener('click', function () {
      var nome = iN.value.trim().replace(/^\{|\}$/g, '').toLowerCase();
      if (!v && !/^[a-z][a-z0-9_]{1,29}$/.test(nome)) { aviso(r, false, 'Nome: só letras minúsculas sem acento, números e _, começando com letra (2 a 30).'); return; }
      var valores = {}; Object.keys(inSh).forEach(function (k) { if (inSh[k].value.trim()) valores[k] = inSh[k].value; });
      if (iT.value === 'fixo' && !iV.value.trim()) { aviso(r, false, 'Escreva o valor.'); return; }
      if (iT.value === 'shopping' && !iV.value.trim() && !Object.keys(valores).length) { aviso(r, false, 'Preencha o valor de pelo menos um shopping (ou o padrão).'); return; }
      ok.disabled = true;
      post(v ? 'variavel_editar' : 'variavel_criar', { nome: v ? v.nome : nome, valor: iV.value, descricao: iD.value, tipo: iT.value, valores: iT.value === 'shopping' ? valores : {} }).then(function (j) {
        ok.disabled = false;
        if (!j.ok) { aviso(r, false, j.erro); return; }
        trocarVariavel(j.variavel); varEditando = null; variaveis(); box.textContent = '';
        aviso($('pbot-var-ret'), true, '{' + j.variavel.nome + '} ' + (v ? 'salva.' : 'criada: use {' + j.variavel.nome + '} no texto das mensagens novas.'));
      });
    });
  }
  function mostrarHistoricoVar(nome, onde, bt) {
    var velho = onde.querySelector('.pbot-hist'); if (velho) { velho.remove(); return; }
    bt.disabled = true;
    post('variavel_historico', { nome: nome }).then(function (j) {
      bt.disabled = false;
      var h = el('div', 'pbot-hist');
      if (!j.ok) { h.appendChild(el('div', 'pbot-retorno erro', j.erro)); onde.appendChild(h); return; }
      arr(j.historico).forEach(function (x) { var it = el('div', 'pbot-hist-it'); it.appendChild(el('div', 'pbot-hist-q', x.quando + (x.quem ? ' · ' + x.quem : ''))); it.appendChild(el('code', null, x.depois)); h.appendChild(it); });
      onde.appendChild(h);
    });
  }

  // ---------------------------------------------------------------- 0.3.0: cadastros (shoppings, técnicos, contatos)
  var APOIO = function () { return dados.apoio || { empresas: [], grupos: [], pessoas: [], setores: [] }; };

  /** Barra acima da tabela (botão "Novo …"). */
  function barra(idTabela, rotulo, aoClicar) {
    var t = $(idTabela); if (!t) return;
    var wrap = t.parentNode, id = idTabela + '-barra', b = $(id);
    if (!b) { b = el('div', 'pbot-barra'); b.id = id; wrap.parentNode.insertBefore(b, wrap); }
    b.textContent = '';
    if (!aoClicar) return;
    var bt = botao('pri', 'ti-plus', rotulo); bt.addEventListener('click', aoClicar); b.appendChild(bt);
  }
  /** Lápis + lixeira (2 cliques) de uma linha. */
  function acoesLinha(podeEditar, podeExcluir, aoEditar, aoExcluir, rotulo) {
    var d = el('div', 'pbot-acoes-linha');
    if (podeEditar) { var e = botao('ico', 'ti-pencil', null, 'Editar ' + rotulo); e.addEventListener('click', aoEditar); d.appendChild(e); }
    if (podeExcluir) {
      var x = botao('ico perigo', 'ti-trash', null, 'Excluir ' + rotulo);
      x.addEventListener('click', function () {
        if (!x.classList.contains('confirmar')) { x.classList.add('confirmar'); x.appendChild(document.createTextNode(' Confirmar?')); return; }
        x.disabled = true; aoExcluir(x);
      });
      d.appendChild(x);
    }
    return d;
  }
  function avisoTopo(ok, txt) {
    var a = $('pbot-retorno-topo');
    if (!a) { a = el('div', 'pbot-retorno'); a.id = 'pbot-retorno-topo'; var er = $('pbot-erro'); er.parentNode.insertBefore(a, er); }
    aviso(a, ok, txt);
    if (ok) setTimeout(function () { if (a.textContent === txt) aviso(a, true, ''); }, 6000);
  }
  function excluirEm(acao, corpo, msgOk, x) {
    post(acao, corpo).then(function (j) {
      if (!j.ok) { avisoTopo(false, j.erro); x.disabled = false; x.classList.remove('confirmar'); x.lastChild.remove(); return; }
      avisoTopo(true, msgOk + (j.aviso || '')); carregar();
    });
  }

  /**
   * Formulário em janela. campos: [{k, rot, tipo: text|num|select|lista|multi|horarios|textarea|check|grupo, opcoes, dica, fixo, largo}]
   * aoSalvar(valores) -> Promise<{ok, erro}>.
   */
  function formulario(titulo, campos, valores, aoSalvar) {
    var fundo = el('div', 'pbot-modal-fundo'), m = el('div', 'pbot-modal'), ent = {};
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', titulo);
    var cab = el('div', 'pbot-modal-cab'); cab.appendChild(el('h4', null, titulo));
    var fx = botao('ico', 'ti-x', null, 'Fechar'); cab.appendChild(fx); m.appendChild(cab);
    var grade = el('div', 'pbot-form');
    campos.forEach(function (c) {
      var bx = el('div', 'pbot-campo' + (c.largo ? ' largo' : '')); bx.setAttribute('data-k', c.k);
      bx.appendChild(el('label', 'pbot-rot', c.rot));
      var v = valores[c.k], inp;
      if (c.tipo === 'select') {
        inp = el('select', 'form-select');
        (typeof c.opcoes === 'function' ? c.opcoes(valores) : c.opcoes).forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if (String(v) === String(o[0])) op.selected = true; inp.appendChild(op); });
      } else if (c.tipo === 'multi') {
        inp = el('div', 'pbot-multi');
        var sel = (v || []).map(String);
        c.opcoes().forEach(function (o) {
          var lb = el('label', 'pbot-multi-it'), ck = el('input'); ck.type = 'checkbox'; ck.value = o[0]; ck.checked = sel.indexOf(String(o[0])) >= 0;
          lb.appendChild(ck); lb.appendChild(document.createTextNode(' ' + o[1])); inp.appendChild(lb);
        });
        sel.filter(function (f) { return !c.opcoes().some(function (o) { return String(o[0]) === f; }); }).forEach(function (f) {
          var lb = el('label', 'pbot-multi-it'), ck = el('input'); ck.type = 'checkbox'; ck.value = f; ck.checked = true;
          lb.appendChild(ck); lb.appendChild(document.createTextNode(' ' + fone(f) + ' (fora do cadastro)')); inp.appendChild(lb);
        });
      } else if (c.tipo === 'horarios') {
        inp = el('div', 'pbot-horarios');
        DIAS.forEach(function (d) {
          var cel = el('div'); cel.appendChild(el('span', 'pbot-sub', DIAS_TXT[d]));
          var i = el('input', 'form-control form-control-sm'); i.value = ((v || {})[d] || ''); i.placeholder = c.varios ? '08:00-18:00' : '10:00-22:00'; i.setAttribute('data-dia', d);
          cel.appendChild(i); inp.appendChild(cel);
        });
        var cp = botao('', 'ti-copy', 'Copiar Seg para Ter–Sex'); cp.addEventListener('click', function () {
          var s = inp.querySelector('[data-dia="seg"]').value; ['ter', 'qua', 'qui', 'sex'].forEach(function (d) { inp.querySelector('[data-dia="' + d + '"]').value = s; });
        });
        inp.appendChild(cp);
      } else if (c.tipo === 'pdf') {
        // 0.6.0 (FAC): escolhe o PDF; vai em base64 dentro do JSON (sem upload multipart). v = { nome, bytes } do que já está gravado
        inp = el('div', 'pbot-pdf'); inp._st = { pdf: null, remover: false };
        var fi = el('input', 'form-control'); fi.type = 'file'; fi.accept = 'application/pdf,.pdf';
        var sit = el('div', 'pbot-dica', v && v.nome ? 'PDF atual: ' + v.nome + ' (' + (v.bytes / 1048576).toFixed(1).replace('.', ',') + ' MB). Escolha outro arquivo para trocar.' : 'Sem PDF: o bot manda só o texto.');
        var rm = null;
        fi.addEventListener('change', function () {
          var f = fi.files && fi.files[0]; inp._st.pdf = null;
          if (!f) { sit.textContent = v && v.nome ? 'PDF atual: ' + v.nome : 'Sem PDF: o bot manda só o texto.'; return; }
          if (f.size > (c.max_bytes || 5242880)) { fi.value = ''; sit.textContent = 'O arquivo tem ' + (f.size / 1048576).toFixed(1).replace('.', ',') + ' MB; o limite aqui é ' + Math.round((c.max_bytes || 5242880) / 1048576) + ' MB (maiores: scripts/fac_carregar_pdf.py).'; return; }
          var fr = new FileReader();
          fr.onload = function () { var u = String(fr.result), i = u.indexOf(','); inp._st.pdf = { nome: f.name, base64: u.slice(i + 1) }; sit.textContent = 'Novo PDF: ' + f.name + ' (' + (f.size / 1048576).toFixed(1).replace('.', ',') + ' MB). Grava ao salvar.'; if (rm) rm.querySelector('input').checked = false; };
          fr.onerror = function () { sit.textContent = 'Não consegui ler o arquivo.'; };
          fr.readAsDataURL(f);
        });
        inp.appendChild(fi); inp.appendChild(sit);
        if (v && v.nome) {
          rm = el('label', 'pbot-multi-it'); var rc = el('input'); rc.type = 'checkbox'; rc.addEventListener('change', function () { inp._st.remover = rc.checked; if (rc.checked) { fi.value = ''; inp._st.pdf = null; } });
          rm.appendChild(rc); rm.appendChild(document.createTextNode(' remover o PDF atual (o bot passa a mandar só o texto)')); inp.appendChild(rm);
        }
      } else if (c.tipo === 'opcoes') {
        inp = editorOpcoes(c, v || [], grade);   // 0.6.1 (menus do FAC)
      } else if (c.tipo === 'contatos') {
        inp = editorContatos(v || [], grade);    // 0.6.3 (contatos do item do FAC)
      } else if (c.tipo === 'lista' && c.linhas) {
        inp = el('textarea', 'form-control'); inp.rows = c.linhas; inp.value = v || '';
      } else if (c.tipo === 'textarea') {
        inp = el('textarea', 'form-control'); inp.rows = c.linhas || 2; inp.value = v || '';
        if (c.max) {
          var ct = el('div', 'pbot-dica'); var atualiza = function () { var n = inp.value.length; ct.textContent = n + ' / ' + (typeof c.max === 'function' ? c.max() : c.max) + ' caracteres'; ct.classList.toggle('pbot-excede', n > (typeof c.max === 'function' ? c.max() : c.max)); };
          inp.addEventListener('input', atualiza); atualiza(); bx.appendChild(inp); bx.appendChild(ct); inp._contador = true;
        }
      } else if (c.tipo === 'check') {
        inp = el('label', 'pbot-multi-it'); var ck2 = el('input'); ck2.type = 'checkbox'; ck2.checked = !!v; inp.appendChild(ck2); inp.appendChild(document.createTextNode(' ' + (c.texto || 'sim')));
      } else {
        inp = el('input', 'form-control'); inp.value = v === undefined || v === null ? '' : v;
        if (c.tipo === 'num') inp.inputMode = 'numeric';
        if (c.tipo === 'grupo') {
          var dl = el('datalist'); dl.id = 'pbot-dl-' + c.k; APOIO().grupos.forEach(function (g) { var o = el('option'); o.value = g.jid; o.label = g.quem; dl.appendChild(o); });
          inp.setAttribute('list', dl.id); bx.appendChild(dl);
        }
      }
      if (c.fixo) { inp.disabled = true; Array.prototype.forEach.call(inp.querySelectorAll ? inp.querySelectorAll('input,select') : [], function (x) { x.disabled = true; }); }
      if (!inp._contador) bx.appendChild(inp); ent[c.k] = { c: c, inp: inp };
      if (c.dica) bx.appendChild(el('div', 'pbot-dica', c.dica));
      grade.appendChild(bx);
    });
    m.appendChild(grade);
    var ret = el('div', 'pbot-retorno'); m.appendChild(ret);
    var rod = el('div', 'pbot-modal-rod'), sv = botao('pri', 'ti-device-floppy', 'Salvar'), cn = botao('', null, 'Cancelar');
    rod.appendChild(cn); rod.appendChild(sv); m.appendChild(rod);
    fundo.appendChild(m); raiz.appendChild(fundo);
    var fechar = function () { fundo.remove(); };
    fx.addEventListener('click', fechar); cn.addEventListener('click', fechar);
    function ler() {
      var o = {};
      Object.keys(ent).forEach(function (k) {
        var c = ent[k].c, inp = ent[k].inp;
        if (c.tipo === 'multi') o[k] = Array.prototype.filter.call(inp.querySelectorAll('input'), function (x) { return x.checked; }).map(function (x) { return x.value; });
        else if (c.tipo === 'horarios') { o[k] = {}; Array.prototype.forEach.call(inp.querySelectorAll('input'), function (x) { o[k][x.getAttribute('data-dia')] = x.value.trim(); }); }
        else if (c.tipo === 'pdf') o[k] = { pdf: inp._st.pdf, remover: inp._st.remover };
        else if (c.tipo === 'opcoes' || c.tipo === 'contatos') o[k] = inp._ler();
        else if (c.tipo === 'check') o[k] = inp.querySelector('input').checked;
        else if (c.tipo === 'lista') o[k] = inp.value.split(/[,;\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
        else o[k] = inp.value.trim();
      });
      return o;
    }
    // campos que dependem de outro (ex.: técnico padrão depende da base)
    campos.forEach(function (c) {
      if (!c.depende) return;
      var de = ent[c.depende].inp;
      de.addEventListener('change', function () {
        var alvo = ent[c.k].inp, atual = alvo.value; alvo.textContent = '';
        c.opcoes(ler()).forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; if (o[0] === atual) op.selected = true; alvo.appendChild(op); });
      });
    });
    sv.addEventListener('click', function () {
      sv.disabled = true; aviso(ret, true, 'gravando…');
      aoSalvar(ler()).then(function (j) {
        if (!j.ok) { aviso(ret, false, j.erro); sv.disabled = false; return; }
        fechar(); avisoTopo(true, j.msg || 'Gravado.'); carregar();
      });
    });
    var primeiro = m.querySelector('input:not([disabled]),select:not([disabled])'); if (primeiro) primeiro.focus();
    return { fundo: fundo, ler: ler };
  }

  function opEmpresas() { return [['', '— escolha —']].concat(APOIO().empresas.map(function (e) { return [e.id, e.id + ' · ' + e.nome]; })); }
  function opTecnicosDa(v) {
    return [['', '— nenhum (marca a lista abaixo) —']].concat(arr(dados.tecnicos).filter(function (t) { return t.empresa === v.empresa; }).map(function (t) { return [t.id_func, t.nome + ' (id ' + t.id_func + ')']; }));
  }
  function opPessoas() { return APOIO().pessoas.map(function (p) { return [p.fone, p.nome + (p.empresa ? ' · ' + p.empresa : '') + ' · ' + fone(p.fone)]; }); }
  function apelidosDe(chave, sozinho) {
    return arr(dados.apelidos && dados.apelidos.itens).filter(function (a) { return a.alvos.indexOf(chave) >= 0 && (sozinho ? a.alvos.length === 1 : a.alvos.length > 1); });
  }

  function formShopping(s) {
    var novo = !s, chave = s ? s.empresa + ':' + s.id_condominio : '';
    var compart = s ? apelidosDe(chave, false).map(function (a) { return a.apelido; }) : [];
    var camposS = [
      { k: 'empresa', rot: 'Base (IXC)', tipo: 'select', opcoes: opEmpresas, fixo: !novo },
      { k: 'id_condominio', rot: 'ID do condomínio no IXC', tipo: 'num', fixo: !novo, dica: novo ? 'O mesmo id do condomínio do cliente no IXC (é por ele que o aviso de chamado acha o shopping).' : null },
      { k: 'nome', rot: 'Nome do shopping', tipo: 'text' },
      { k: 'grupo', rot: 'Grupo do WhatsApp (avisos de chamado)', tipo: 'grupo', largo: true, dica: 'Escolha um grupo já usado ou cole o id do grupo (…@g.us).' },
      { k: 'tec_padrao', rot: 'Técnico padrão', tipo: 'select', opcoes: opTecnicosDa, depende: 'empresa', dica: 'Quem o bot responde nos shoppings fixos.' },
      { k: 'tipo', rot: 'Tipo de escala', tipo: 'select', opcoes: [['fixo', 'fixo (técnico padrão)'], ['12x36', '12x36 (planilha ESCALAS)'], ['escala', 'escala (equipe)']] },
      { k: 'horarios', rot: 'Horário de atendimento (vazio = não atende)', tipo: 'horarios', largo: true },
      { k: 'equipe', rot: 'Equipe (12x36 / escala)', tipo: 'text', largo: true, dica: 'Escala (equipe): é quem o bot responde, sem olhar a planilha. 12x36: usada quando a planilha não tem o dia. Ex.: Fulano (41) 99999-0000; Beltrano (41) 98888-0000' },
      { k: 'marcar_sem_tec', rot: 'Marcar quando o chamado está sem técnico', tipo: 'multi', opcoes: opPessoas, largo: true },
      { k: 'marcar_escalar', rot: 'Marcar também quando escala (reaviso escalado)', tipo: 'multi', opcoes: opPessoas, largo: true },
      { k: 'apelidos', rot: 'Apelidos (como perguntam no grupo)', tipo: 'lista', largo: true,
        dica: 'Separados por vírgula, ex.: palladium, palladium cwb. ' + (compart.length ? 'Também responde por (cidade/rede, não muda aqui): ' + compart.join(', ') + '.' : '') + ' Valem no WhatsApp a partir do whatsapp-ixc 0.4.0.' },
      { k: 'obs', rot: 'Observação (aparece na resposta do bot)', tipo: 'text', largo: true },
    ];
    var v = novo ? { tipo: 'fixo', horarios: {}, marcar_sem_tec: [], marcar_escalar: [], apelidos: '' } : {
      empresa: s.empresa, id_condominio: s.id_condominio, nome: s.nome, grupo: s.grupo, tec_padrao: s.tec_padrao, tipo: s.tipo, horarios: s.horarios,
      equipe: s.equipe, obs: s.obs, marcar_sem_tec: s.marcar_sem_tec ? s.marcar_sem_tec.split(',') : [], marcar_escalar: s.marcar_escalar ? s.marcar_escalar.split(',') : [],
      apelidos: apelidosDe(chave, true).map(function (a) { return a.apelido; }).join(', ') };
    if (dados.apelidos && dados.apelidos.instalado === false) camposS = camposS.filter(function (c) { return c.k !== 'apelidos'; });
    return formulario(novo ? 'Novo shopping' : 'Editar ' + s.nome, camposS, v, function (d) {
      if (!novo) { d.empresa = s.empresa; d.id_condominio = s.id_condominio; }
      return post('shopping_salvar', { novo: novo, dados: d }).then(function (j) { if (j.ok) j.msg = 'Shopping "' + d.nome + '" ' + (novo ? 'criado.' : 'salvo.'); return j; });
    });
  }
  function formTecnico(t) {
    var novo = !t;
    return formulario(novo ? 'Novo técnico' : 'Editar ' + t.nome, [
      { k: 'empresa', rot: 'Base (IXC)', tipo: 'select', opcoes: opEmpresas, fixo: !novo },
      { k: 'id_func', rot: 'ID do colaborador no IXC', tipo: 'num', fixo: !novo, dica: novo ? 'O id do técnico no IXC da base: é por ele que o bot sabe quem foi atribuído no chamado.' : null },
      { k: 'nome', rot: 'Nome', tipo: 'text', dica: 'É o nome que o bot mostra, inclusive nos shoppings 12x36.' },
      { k: 'nome_planilha', rot: 'Nome na planilha ESCALAS (opcional)', tipo: 'text', dica: 'Como ele aparece na planilha dos 12x36. Preencha se o nome acima não começa igual ao da planilha (ex.: "Juliano"). Vazio = usa o nome.' },
      { k: 'fone', rot: 'WhatsApp', tipo: 'text', dica: 'DDD + número, ex.: 41 99999-0000. Trocar aqui troca também nas listas de marcação dos shoppings.' },
      { k: 'grupo', rot: 'Grupo do técnico (opcional)', tipo: 'grupo', largo: true, dica: 'Usado quando o chamado não tem shopping.' },
    ], novo ? {} : { empresa: t.empresa, id_func: t.id_func, nome: t.nome, nome_planilha: t.nome_planilha || '', fone: t.fone ? fone(t.fone) : '', grupo: t.grupo }, function (d) {
      if (!novo) { d.empresa = t.empresa; d.id_func = t.id_func; }
      return post('tecnico_salvar', { novo: novo, dados: d }).then(function (j) { if (j.ok) j.msg = 'Técnico "' + d.nome + '" ' + (novo ? 'criado.' : 'salvo.'); return j; });
    });
  }
  function formContato(c) {
    var novo = !c;
    var op12 = [['', '— horário próprio (abaixo) —']].concat(arr(dados.shoppings).filter(function (s) { return s.tipo !== 'fixo'; }).map(function (s) { return [s.empresa + ':' + s.id_condominio, 'segue a 12x36 de ' + s.nome]; }));
    return formulario(novo ? 'Novo contato de setor' : 'Editar ' + c.nome, [
      { k: 'setor', rot: 'Setor', tipo: 'select', opcoes: APOIO().setores.map(function (s) { return [s, SETOR_TXT[s] || s]; }) },
      { k: 'ordem', rot: 'Ordem na resposta', tipo: 'num' },
      { k: 'nome', rot: 'Nome', tipo: 'text' },
      { k: 'fone', rot: 'WhatsApp', tipo: 'text', dica: 'DDD + número. É marcado com @ na resposta.' },
      { k: 'escala', rot: 'Escala', tipo: 'select', opcoes: op12, largo: true },
      { k: 'horarios', rot: 'Horário (vazio = não atende; vários: 08:00-12:00,13:00-18:00)', tipo: 'horarios', varios: true, largo: true },
      { k: 'obs', rot: 'Observação', tipo: 'text', largo: true },
      { k: 'ativo', rot: 'Ativo', tipo: 'check', texto: 'aparece nas respostas do bot' },
    ], novo ? { setor: 'n2', ordem: 0, ativo: true, horarios: {} } : { setor: c.setor, ordem: c.ordem, nome: c.nome, fone: c.fone ? fone(c.fone) : '', escala: c.escala, horarios: c.horarios, obs: c.obs, ativo: c.ativo },
    function (d) {
      d.id = novo ? 0 : c.id;
      return post('contato_salvar', { dados: d }).then(function (j) { if (j.ok) j.msg = 'Contato "' + d.nome + '" ' + (novo ? 'criado.' : 'salvo.'); return j; });
    });
  }

  // ---------------------------------------------------------------- 0.5.0: Operação (o painel opera o bot)
  var ADMIN = raiz.getAttribute('data-admin') === '1';
  var MODO_COR = { NENHUM: '#64748b', SIMULAR: '#d97706', REAL: '#16a34a' };
  var MODO_TXT = { NENHUM: 'não envia nada (só avança a leitura)', SIMULAR: 'tudo vai para o número de teste', REAL: 'envia de verdade aos técnicos e grupos' };
  var servicos = null, servicosEm = '';
  function tipos() { return (dados && dados.parametros_tipos) || {}; }
  function haMin(iso) {
    if (!iso) return '';
    var t = Date.parse(iso); if (isNaN(t)) return iso;
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'agora'; if (m < 60) return 'há ' + m + ' min';
    if (m < 1440) return 'há ' + Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '');
    return 'há ' + Math.floor(m / 1440) + ' dia(s)';
  }
  function minTxt(m) { if (m === null || m === undefined || m === '') return '—'; m = +m; return m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.floor(m / 60) + ' h' : 'há ' + Math.floor(m / 1440) + ' dia(s)'; }

  function cartaoModo(chave, titulo) {
    var atual = String(param(chave) === null ? '' : param(chave)).toUpperCase();
    var efetivo = chave === 'envio_lembretes' && atual === '' ? String(param('envio') || 'NENHUM').toUpperCase() : (atual || 'NENHUM');
    var c = el('div', 'pbot-card pbot-op-modo');
    var h = el('div', 'pbot-card-cab'); h.appendChild(el('i', 'ti ' + (chave === 'envio' ? 'ti-bell-ringing' : 'ti-calendar-time')));
    var tt = el('div'); tt.appendChild(el('b', null, titulo)); tt.appendChild(el('div', 'pbot-sub', 'parâmetro ' + chave)); h.appendChild(tt); c.appendChild(h);
    var st = el('div', 'pbot-chips'); st.appendChild(pill(efetivo + (chave === 'envio_lembretes' && atual === '' ? ' (igual aos avisos)' : ''), MODO_COR[efetivo]));
    if (efetivo === 'SIMULAR') st.appendChild(pill('teste: ' + (fone(param('envio_teste_para')) || '—'), '#d97706'));
    c.appendChild(st);
    c.appendChild(el('p', 'pbot-card-desc', MODO_TXT[efetivo] || ''));
    var ret = el('div', 'pbot-retorno');
    if (pode('avisos', 'editar')) {
      var seg = el('div', 'pbot-seg'), ops = (chave === 'envio_lembretes' ? [['', 'Igual aos avisos']] : []).concat([['NENHUM', 'Nenhum'], ['SIMULAR', 'Simular'], ['REAL', 'Real']]);
      var conf = el('div', 'pbot-op-confirma'); conf.hidden = true;
      ops.forEach(function (o) {
        var b = botao(o[0] === atual ? 'pri' : '', null, o[1]); b.setAttribute('data-modo', o[0]);
        b.addEventListener('click', function () {
          if (o[0] === atual) return;
          if (o[0] === 'REAL') { conf.hidden = false; var i = conf.querySelector('input'); i.value = ''; i.focus(); return; }
          gravarModo(chave, o[0], '', ret);
        });
        seg.appendChild(b);
      });
      c.appendChild(seg);
      conf.appendChild(el('div', 'pbot-dica', 'Modo REAL manda mensagens de verdade. Para confirmar, digite REAL:'));
      var ci = el('input', 'form-control form-control-sm'); ci.setAttribute('aria-label', 'Digite REAL para confirmar'); conf.appendChild(ci);
      var cb = botao('pri', 'ti-check', 'Ligar REAL'), cx = botao('', null, 'Cancelar');
      cb.addEventListener('click', function () { gravarModo(chave, 'REAL', ci.value, ret); });
      cx.addEventListener('click', function () { conf.hidden = true; });
      conf.appendChild(cb); conf.appendChild(cx); c.appendChild(conf);
    }
    c.appendChild(ret);
    return c;
  }
  function gravarModo(chave, valor, confirmar, ret) {
    aviso(ret, true, 'gravando…');
    post('modo_envio', { chave: chave, valor: valor, confirmar: confirmar }).then(function (j) {
      if (!j.ok) { aviso(ret, false, j.erro); return; }
      avisoTopo(true, 'Modo ' + (chave === 'envio' ? 'dos avisos' : 'dos lembretes') + ': ' + (valor || 'igual aos avisos') + '. O bot usa a partir da próxima rodada.');
      carregar();
    });
  }

  function auditoriaEm(t, lista) {
    if (!t) return;
    if (lista === null || lista === undefined) { tabela(t, ['Aviso'], [['Rode o painelbot/sql/01-mensagens-perguntas.sql desta versão para registrar as alterações.']]); return; }
    var NOME = { parametro: 'parâmetro', base: 'base', base_token: 'token do IXC', base_criar: 'criou base', workflow_pausar: 'pausou workflow', workflow_retomar: 'retomou workflow', workflow_rodar: 'rodou agora' };
    tabela(t, ['Quando', 'Quem', 'O quê', 'Item', 'Antes', 'Depois'],
      arr(lista).map(function (a) { return [a.em, a.quem, NOME[a.acao] || a.acao, a.alvo, a.antes, a.depois]; }), 'Nenhuma alteração registrada ainda.');
  }

  function workflowsTab() {
    var t = $('pbot-op-workflows'); if (!t) return;
    var av = $('pbot-op-n8n-aviso');
    if (!servicos) { aviso(av, true, 'consultando o n8n…'); tabela(t, ['Workflow'], []); return; }
    var n = servicos.n8n || {};
    if (!n.ok) { aviso(av, false, n.erro || 'n8n indisponível.'); tabela(t, ['Workflow'], [], 'Sem dados do n8n.'); return; }
    aviso(av, true, n.execucoes_lidas === false ? 'Não deu para ler as execuções (a chave do n8n precisa do escopo de execuções).' : '');
    var cor = { success: '#16a34a', error: '#dc2626', crashed: '#dc2626', running: '#2563eb', waiting: '#d97706', canceled: '#64748b' };
    var txt = { success: 'ok', error: 'erro', crashed: 'erro', running: 'rodando', waiting: 'aguardando', canceled: 'cancelada' };
    tabela(t, ['Workflow', 'Estado', 'Última execução', 'Último erro', ''],
      arr(n.workflows).map(function (w) {
        var nome = el('div'); nome.appendChild(el('b', null, w.apelido || w.nome));
        if (w.apelido) nome.appendChild(el('div', 'pbot-sub', w.nome)); else if (!w.controlavel) nome.appendChild(el('div', 'pbot-sub', 'fora do bot: só leitura'));
        var u = w.ultima, ult = u ? bloco(pill(txt[u.status] || u.status || '—', cor[u.status]), haMin(u.inicio)) : '—';
        var err = w.ultimo_erro ? bloco(pill('erro', '#dc2626'), haMin(w.ultimo_erro.inicio) + ' · execução ' + w.ultimo_erro.id) : 'nenhum recente';
        var acao = '';
        if (w.controlavel && pode('avisos', 'editar')) {
          var b = botao(w.ativo ? 'perigo' : 'pri', w.ativo ? 'ti-player-pause' : 'ti-player-play', w.ativo ? 'Pausar' : 'Retomar');
          b.addEventListener('click', function () {
            if (w.ativo && !b.classList.contains('confirmar')) { b.classList.add('confirmar'); b.lastChild.textContent = 'Confirmar pausa?'; return; }
            b.disabled = true;
            post('workflow_ligar', { id: w.id, ativo: !w.ativo }).then(function (j) {
              if (!j.ok) { b.disabled = false; avisoTopo(false, j.erro); return; }
              avisoTopo(true, '"' + (w.apelido || w.nome) + '" ' + (j.workflow.depois ? 'retomado: volta a rodar.' : 'pausado: não roda até retomar.'));
              statusServicos(); carregar();
            });
          });
          acao = el('div', 'pbot-acoes-linha'); acao.appendChild(b);
          // 0.5.1: Rodar agora (webhook do whatsapp-ixc 0.6.5; o próprio workflow ignora se a última rodada começou há pouco)
          if (w.ativo && w.rodar) {
            var rr = botao('', 'ti-player-track-next', 'Rodar agora');
            rr.addEventListener('click', function () {
              rr.disabled = true;
              post('workflow_rodar', { id: w.id }).then(function (j) {
                rr.disabled = false;
                if (!j.ok) { avisoTopo(false, j.erro); return; }
                avisoTopo(true, '"' + (w.apelido || w.nome) + '": pedido enviado. Se a última rodada começou há menos de ' + ({ '01': 2, '02': 4, '04': 5 }[(String(w.apelido).match(/\((\d\d)\)/) || [])[1]] || 2) +
                  ' min, o bot não roda de novo (trava contra aviso em dobro). A última execução atualiza em alguns segundos.');
                setTimeout(function () { statusServicos(); carregar(); }, 5000);
              });
            });
            acao.appendChild(rr);
          } else if (w.ativo && !w.rodar) {
            acao.appendChild(el('div', 'pbot-sub', 'Rodar agora: atualizar o bot para a 0.6.5'));
          }
        }
        return [nome, w.ativo ? pill('ativo', '#16a34a') : pill('pausado', '#64748b'), ult, err, acao];
      }), 'Nenhum workflow no n8n.');
  }
  function wahaTab() {
    var w = $('pbot-op-waha'); if (!w) return;
    w.textContent = '';
    if (!servicos) { w.appendChild(el('span', 'pbot-sub', 'consultando o WAHA…')); return; }
    var x = servicos.waha || {};
    var cor = { WORKING: '#16a34a', STARTING: '#d97706', SCAN_QR_CODE: '#dc2626', FAILED: '#dc2626', STOPPED: '#dc2626' };
    var txt = { WORKING: 'conectado', STARTING: 'iniciando', SCAN_QR_CODE: 'desconectado: ler o QR code no WAHA', FAILED: 'falhou', STOPPED: 'parado' };
    w.appendChild(el('span', 'pbot-sub', 'sessão ' + (x.sessao || '—') + ' '));
    if (!x.ok) { w.appendChild(pill('sem status', '#64748b')); w.appendChild(el('div', 'pbot-nota', x.erro || '')); return; }
    w.appendChild(pill(txt[x.status] || x.status, cor[x.status] || '#64748b'));
    if (x.nome) w.appendChild(el('span', 'pbot-sub', ' · ' + x.nome));
  }
  function basesTab() {
    var t = $('pbot-op-bases'); if (!t) return;
    if (ADMIN && pode('config', 'editar')) barra('pbot-op-bases', 'Nova base', function () { formNovaBase(); });   // 0.5.1
    var h = +dados.hora_num, comercial = h >= 8 && h < 20;
    var ed = pode('config', 'editar');
    tabela(t, ['Base', 'Nome', 'Ativa', 'Último evento lido', 'Assuntos ignorados', 'Financeiros', 'Sem técnico e sem shopping', ''],
      arr(dados.empresas).map(function (e) {
        var lento = e.ativo && comercial && e.minutos_evento !== null && +e.minutos_evento > 60;
        var ult = bloco(lento ? pill(minTxt(e.minutos_evento), '#d97706') : minTxt(e.minutos_evento), lento ? 'sem O.S. nova há mais de 1 h no horário comercial: conferir o IXC/token' : '');
        var ac = el('div', 'pbot-acoes-linha');
        if (ed) { var b = botao('ico', 'ti-pencil', null, 'Editar base ' + e.id); b.addEventListener('click', function () { formBase(e); }); ac.appendChild(b); }
        if (ed && ADMIN) { var k = botao('ico', 'ti-key', null, 'Trocar token do IXC de ' + e.id); k.addEventListener('click', function () { formToken(e); }); ac.appendChild(k); }
        return [e.id, e.nome, e.ativo ? pill('sim', '#16a34a') : pill('não', '#64748b'), ult, e.ignorar_assuntos || '—', e.assuntos_financeiros || '—', e.semtec_sem_local ? 'avisa' : 'ignora', ac];
      }), 'Nenhuma base cadastrada.');
  }
  function formBase(e) {
    return formulario('Editar base ' + e.id, [
      { k: 'nome', rot: 'Nome', tipo: 'text' },
      { k: 'base_url', rot: 'Endereço do IXC', tipo: 'text', largo: true, dica: 'https://ixc.suaempresa.com.br (sem /webservice)' },
      { k: 'ativo', rot: 'Ativa', tipo: 'check', texto: 'o bot lê os chamados desta base' },
      { k: 'semtec_sem_local', rot: 'Chamado sem técnico e sem shopping', tipo: 'check', texto: 'avisa no grupo de chamados sem shopping' },
      { k: 'dono_id', rot: 'Dono do número (id do colaborador no IXC)', tipo: 'num', dica: 'Chamados atribuídos a ele vão para o grupo do dono. Vazio = nenhum.' },
      { k: 'ignorar_assuntos', rot: 'Assuntos ignorados (ids do IXC)', tipo: 'text', largo: true, dica: 'Separados por vírgula. Não avisa nem lembra (ex.: projetos de T.I).' },
      { k: 'assuntos_financeiros', rot: 'Assuntos financeiros (ids do IXC)', tipo: 'text', largo: true, dica: 'Separados por vírgula. Não avisa nem lembra.' },
    ], { nome: e.nome, base_url: e.base_url, ativo: e.ativo, semtec_sem_local: e.semtec_sem_local, dono_id: e.dono_id, ignorar_assuntos: e.ignorar_assuntos, assuntos_financeiros: e.assuntos_financeiros },
    function (d) { return post('base_salvar', { id: e.id, dados: d }).then(function (j) { if (j.ok) j.msg = 'Base ' + e.id + ' salva.'; return j; }); });
  }
  function formNovaBase() {   // 0.5.1: só administrador; nasce inativa, começando do último evento do IXC
    return formulario('Nova base do IXC', [
      { k: 'id', rot: 'Sigla da base', tipo: 'text', dica: 'Letras maiúsculas/números, ex.: 4B, PONTO. É a usada nos shoppings e técnicos (não muda depois).' },
      { k: 'nome', rot: 'Nome', tipo: 'text' },
      { k: 'base_url', rot: 'Endereço do IXC', tipo: 'text', largo: true, dica: 'https://ixc.suaempresa.com.br (sem /webservice). O painel testa o token aqui antes de criar.' },
      { k: 'token', rot: 'Token da API (id:chave)', tipo: 'text', largo: true, dica: 'Não aparece de novo depois de salvo.' },
      { k: 'dono_id', rot: 'Dono do número (id do colaborador no IXC)', tipo: 'num' },
      { k: 'ignorar_assuntos', rot: 'Assuntos ignorados (ids do IXC)', tipo: 'text', largo: true },
      { k: 'assuntos_financeiros', rot: 'Assuntos financeiros (ids do IXC)', tipo: 'text', largo: true },
      { k: 'semtec_sem_local', rot: 'Chamado sem técnico e sem shopping', tipo: 'check', texto: 'avisa no grupo de chamados sem shopping' },
    ], {}, function (d) {
      return post('base_criar', { dados: d }).then(function (j) {
        if (j.ok) j.msg = 'Base ' + j.base.id + ' criada INATIVA, começando do evento ' + j.base.ultimo_evento + ' do IXC (não lê o histórico). Cadastre shoppings e técnicos e depois ative no lápis.';
        return j;
      });
    });
  }
  function formToken(e) {
    return formulario('Trocar token do IXC — ' + e.id, [
      { k: 'token', rot: 'Novo token (id:chave do usuário da API no IXC)', tipo: 'text', largo: true,
        dica: 'O token atual não é mostrado (ninguém no painel consegue ler). Ao salvar, o bot passa a usar o novo na próxima rodada. Fica registrado quem trocou, sem o token.' },
    ], {}, function (d) { return post('base_token', { id: e.id, token: d.token }).then(function (j) { if (j.ok) j.msg = 'Token do IXC de ' + e.id + ' trocado.'; return j; }); });
  }
  function formParametro(p) {
    var tp = tipos()[p.chave] || { tipo: 'livre', rotulo: p.descricao || p.chave };
    var c = { k: 'valor', rot: tp.rotulo, tipo: 'text', largo: true };
    if (tp.tipo === 'simnao') { c.tipo = 'select'; c.opcoes = [['sim', 'sim'], ['nao', 'não']]; }
    else if (tp.tipo === 'modo' || tp.tipo === 'modo_lemb') { c.tipo = 'select'; c.opcoes = (tp.tipo === 'modo_lemb' ? [['', 'igual aos avisos (vazio)']] : []).concat([['NENHUM', 'NENHUM — não envia'], ['SIMULAR', 'SIMULAR — só para o número de teste'], ['REAL', 'REAL — envia de verdade']]); }
    else if (tp.tipo === 'facmodo') { c.tipo = 'select'; c.opcoes = [['NENHUM', 'NENHUM — FAC desligado'], ['EU', 'EU — só a conversa do próprio número'], ['LISTA', 'LISTA — técnicos cadastrados e números liberados'], ['TODOS', 'TODOS — qualquer pessoa (pede confirmação na aba FAC)']]; c.dica = 'Para ligar TODOS use a aba FAC.'; }
    else if (tp.tipo === 'int') { c.tipo = 'num'; c.dica = 'de ' + tp.min + ' a ' + tp.max; }
    else if (tp.tipo === 'hora') { c.tipo = 'num'; c.dica = 'hora cheia, 0 a 23'; }
    else if (tp.tipo === 'fone' || tp.tipo === 'fone_ou_vazio') c.dica = 'DDD + número' + (tp.tipo === 'fone_ou_vazio' ? ' (vazio = não sai)' : '');
    else if (tp.tipo === 'jid' || tp.tipo === 'jids') { c.tipo = tp.tipo === 'jid' ? 'grupo' : 'textarea'; c.dica = tp.tipo === 'jids' ? 'ids de grupo (…@g.us) separados por vírgula' : 'id do grupo (…@g.us)'; }
    else if (tp.tipo === 'livre' || tp.tipo === 'trocas') c.tipo = 'textarea';
    var campos = [c];
    if (tp.tipo === 'modo' || tp.tipo === 'modo_lemb') campos.push({ k: 'confirmar', rot: 'Para ligar o modo REAL, digite REAL', tipo: 'text' });
    var v = { valor: tp.tipo === 'fone' || tp.tipo === 'fone_ou_vazio' ? fone(p.valor) : p.valor };
    return formulario('Parâmetro ' + p.chave, campos, v, function (d) {
      return post('parametro_salvar', { chave: p.chave, valor: d.valor, confirmar: d.confirmar || '' }).then(function (j) {
        if (j.ok) j.msg = j.parametro.valor === j.parametro.antes ? 'Sem mudança em ' + p.chave + '.' : 'Parâmetro ' + p.chave + ' salvo. O bot usa a partir da próxima rodada.';
        return j;
      });
    });
  }
  function statusServicos() {
    if (!$('pbot-op-workflows')) return;
    post('operacao_status', {}).then(function (j) {
      servicos = j.ok ? j : { n8n: { ok: false, erro: j.erro }, waha: { ok: false, erro: j.erro } };
      var d = new Date(); servicosEm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      workflowsTab(); wahaTab(); var hr = $('pbot-op-hora'); if (hr) hr.textContent = '· consultado às ' + servicosEm;
    });
  }
  function operacao() {
    var m = $('pbot-op-modos'); if (!m) return;
    m.textContent = '';
    m.appendChild(cartaoModo('envio', 'Avisos de chamado'));
    m.appendChild(cartaoModo('envio_lembretes', 'Lembretes de visita'));
    var b = $('pbot-op-barra');
    if (b && !b.firstChild) { var at = botao('', 'ti-refresh', 'Atualizar status'); at.addEventListener('click', function () { servicos = null; workflowsTab(); wahaTab(); statusServicos(); }); b.appendChild(at); }
    workflowsTab(); wahaTab(); basesTab();
    auditoriaEm($('pbot-op-auditoria'), dados.auditoria === null ? null : arr(dados.auditoria).slice(0, 15));
    if (!servicos) statusServicos();
  }

  // ---------------------------------------------------------------- 0.6.0: FAC (atendimento por WhatsApp no particular)
  var FAC_MODOS = [['NENHUM', 'Desligado', 'não responde ninguém'], ['EU', 'Só eu', 'responde só a conversa do próprio número (a 2121)'],
    ['LISTA', 'Lista', 'técnicos cadastrados + números liberados abaixo'], ['TODOS', 'Todos', 'qualquer pessoa que escrever para o número']];
  var FAC_COR = { NENHUM: '#64748b', EU: '#2563eb', LISTA: '#16a34a', TODOS: '#d97706' };
  var FAC_ST = { enviado: '#16a34a', menu: '#2563eb', falha: '#dc2626', limite: '#d97706', 'sem telefone': '#64748b' };
  function facCorta(t, n) { t = String(t || '').replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
  function facMB(b) { return (b / 1048576).toFixed(1).replace('.', ',') + ' MB'; }

  function facModoCard(f) {
    var alvo = $('pbot-fac-modo'); alvo.textContent = '';
    var ed = pode('fac', 'editar');
    var c = el('div', 'pbot-card pbot-op-modo');
    var h = el('div', 'pbot-card-cab'); h.appendChild(el('i', 'ti ti-headset'));
    var tt = el('div'); tt.appendChild(el('b', null, 'Quem o FAC atende')); tt.appendChild(el('div', 'pbot-sub', 'parâmetros fac_modo e fac_max_hora · workflow "07 FAC" do whatsapp-ixc')); h.appendChild(tt); c.appendChild(h);
    var st = el('div', 'pbot-chips'); st.appendChild(pill(f.modo === 'NENHUM' ? 'DESLIGADO' : f.modo, FAC_COR[f.modo])); st.appendChild(pill(f.enviados24 + ' respostas nas últimas 24 h', '#16a34a'));
    if (f.menus24) st.appendChild(pill(f.menus24 + (f.menus24 === 1 ? ' menu enviado' : ' menus enviados'), '#2563eb'));
    if (f.outros24) st.appendChild(pill(f.outros24 + ' sem envio (limite/falha)', '#d97706'));
    c.appendChild(st);
    var atual = FAC_MODOS.filter(function (m) { return m[0] === f.modo; })[0];
    c.appendChild(el('p', 'pbot-card-desc', atual ? atual[2] : ''));
    var ret = el('div', 'pbot-retorno');
    if (!f.modo_existe) { aviso(ret, false, 'O parâmetro fac_modo não existe no banco do bot: rode o 03_fac.sql do whatsapp-ixc.'); c.appendChild(ret); alvo.appendChild(c); return; }
    if (ed) {
      var seg = el('div', 'pbot-seg'), conf = el('div', 'pbot-op-confirma'); conf.hidden = true;
      var salvar = function (modo, confirmar, max) {
        aviso(ret, true, 'gravando…');
        post('fac_modo', { modo: modo, max_hora: max, confirmar: confirmar || '' }).then(function (j) {
          if (!j.ok) { aviso(ret, false, j.erro); return; }
          avisoTopo(true, 'FAC: modo ' + j.fac.modo + ', até ' + j.fac.max_hora + ' respostas por número por hora. O bot usa na próxima mensagem.'); carregar();
        });
      };
      var maxIn = el('input', 'form-control form-control-sm'); maxIn.type = 'number'; maxIn.min = 0; maxIn.max = 60; maxIn.value = f.max_hora; maxIn.style.width = '80px';
      FAC_MODOS.forEach(function (m) {
        var b = botao(m[0] === f.modo ? 'pri' : '', null, m[1]); b.setAttribute('data-modo', m[0]); b.title = m[2];
        b.addEventListener('click', function () {
          if (m[0] === f.modo) return;
          if (m[0] === 'TODOS') {
            conf.hidden = false; conf.textContent = '';
            conf.appendChild(el('div', 'pbot-sub', 'TODOS responde qualquer pessoa que escrever para o número. Digite TODOS para confirmar:'));
            var i = el('input', 'form-control form-control-sm'); i.setAttribute('data-confirma', '1'); var ok = botao('pri', 'ti-check', 'Confirmar');
            ok.addEventListener('click', function () { salvar('TODOS', i.value, maxIn.value); });
            conf.appendChild(i); conf.appendChild(ok); i.focus(); return;
          }
          conf.hidden = true; salvar(m[0], '', maxIn.value);
        });
        seg.appendChild(b);
      });
      c.appendChild(seg); c.appendChild(conf);
      var lim = el('div', 'pbot-op-confirma'); lim.appendChild(el('span', 'pbot-sub', 'Máximo de respostas por número por hora (0 = sem limite): ')); lim.appendChild(maxIn);
      var bl = botao('', 'ti-device-floppy', 'Salvar limite'); bl.addEventListener('click', function () { salvar(f.modo, '', maxIn.value); });
      lim.appendChild(bl); c.appendChild(lim);
    }
    c.appendChild(ret); alvo.appendChild(c);
  }

  // 0.6.3: contatos de setor que vão junto com o item, escolhidos um a um; a ordem da lista é a ordem de envio
  function facContato(id) { var l = arr(dados.fac.contatos); for (var k = 0; k < l.length; k++) if (l[k].id === id) return l[k]; return null; }
  function setorRot(s) { return { n2: 'Suporte N2', financeiro: 'Financeiro', comercial: 'Comercial', compras: 'Compras', rh: 'RH' }[s] || String(s).toUpperCase(); }
  function editorContatos(valor, grade) {
    var cx = el('div', 'pbot-opcoes'), lista = el('div', 'pbot-opcoes-lista'), previa = el('div', 'pbot-previa');
    var add = el('select', 'form-select form-select-sm'); add.setAttribute('data-add', '1');
    var sel = valor.filter(function (id) { return facContato(id); });
    var formato = function () { var s = grade.querySelector('[data-k="formato"] select'); return s ? s.value : 'cartao'; };
    function mover(i, j) { var x = sel[i]; sel[i] = sel[j]; sel[j] = x; atualizar(); }
    function atualizar() {
      lista.textContent = '';
      sel.forEach(function (id, i) {
        var c = facContato(id), r = el('div', 'pbot-opcao'); r.setAttribute('data-contato', id);
        r.appendChild(el('span', 'pbot-opcao-n', (i + 1) + '.'));
        r.appendChild(el('span', 'pbot-contato-nome', setorRot(c.setor) + ' · ' + c.nome + ' · ' + fone(c.fone) + (c.ativo ? '' : ' (inativo: o bot não manda)')));
        var sobe = botao('ico', 'ti-arrow-up', null, 'Subir'), desce = botao('ico', 'ti-arrow-down', null, 'Descer'), tira = botao('ico perigo', 'ti-x', null, 'Tirar do item');
        sobe.setAttribute('data-sobe', '1'); tira.setAttribute('data-tira', '1'); sobe.disabled = i === 0; desce.disabled = i === sel.length - 1;
        sobe.addEventListener('click', function () { mover(i, i - 1); });
        desce.addEventListener('click', function () { mover(i, i + 1); });
        tira.addEventListener('click', function () { sel.splice(i, 1); atualizar(); });
        r.appendChild(sobe); r.appendChild(desce); r.appendChild(tira); lista.appendChild(r);
      });
      add.textContent = '';
      var vazio = el('option', null, '— acrescentar contato —'); vazio.value = ''; add.appendChild(vazio);
      var grupos = {};
      arr(dados.fac.contatos).forEach(function (c) {
        if (sel.indexOf(c.id) >= 0 || !c.fone) return;
        if (!grupos[c.setor]) { grupos[c.setor] = el('optgroup'); grupos[c.setor].label = setorRot(c.setor); add.appendChild(grupos[c.setor]); }
        var op = el('option', null, c.nome + ' · ' + fone(c.fone) + (c.ativo ? '' : ' (inativo)')); op.value = c.id; grupos[c.setor].appendChild(op);
      });
      var vivos = sel.map(facContato).filter(function (c) { return c.ativo; });
      previa.classList.toggle('pbot-excede', formato() === 'cartao' && sel.length > 1);
      if (formato() === 'cartao' && sel.length > 1) previa.textContent = 'No cartão vai um contato só: tire os outros ou mude o formato para texto.';
      else if (!vivos.length) previa.textContent = sel.length ? 'Nenhum contato ativo: o bot manda só o texto do item.' : 'Sem contatos: o bot manda só o texto do item.';
      else if (formato() === 'cartao') previa.textContent = 'Depois do texto, vai o cartão de contato de ' + vivos[0].nome + ' (' + fone(vivos[0].fone) + ').';
      else previa.textContent = 'Depois do texto, vai esta mensagem:\n🤖 FAC: Contatos\n' + vivos.map(function (c) { return '• ' + c.nome + ': ' + fone(c.fone); }).join('\n');
    }
    add.addEventListener('change', function () { if (add.value) { sel.push(+add.value); atualizar(); } });
    cx.appendChild(lista); cx.appendChild(add); cx.appendChild(previa);
    var sf = grade.querySelector('[data-k="formato"] select'); if (sf) sf.addEventListener('change', atualizar);
    cx._ler = function () { return sel.slice(); };
    atualizar();
    return cx;
  }

  function formFacItem(i) {
    var f = dados.fac, novo = !i, temC = !!f.contatos;
    return formulario(novo ? 'Novo item do FAC' : 'Editar ' + i.titulo, [
      { k: 'titulo', rot: 'Nome do item', tipo: 'text', largo: true, dica: 'Só para vocês (ex.: Roteador TP-Link AC20).' },
      { k: 'arquivo', rot: 'PDF do manual (opcional)', tipo: 'pdf', largo: true, max_bytes: f.max_pdf },
      { k: 'texto', rot: 'Texto que o bot manda (com PDF, vai como legenda do arquivo)', tipo: 'textarea', linhas: 5, largo: true, max: function () { return 1000; },
        dica: 'É este texto que a pessoa recebe — curto, não o passo a passo (esse fica no PDF). Sem PDF pode ter até 3000 caracteres.' },
      { k: 'palavras', rot: 'Palavras que acionam (separadas por vírgula)', tipo: 'lista', largo: true,
        dica: 'Como a pessoa escreve: ax2s, tp-link, huawei. Sem acento nem maiúscula; mínimo 3 letras. Cada palavra fica em um só item.' },
    ].concat(temC ? [
      { k: 'formato', rot: 'Como mandar os contatos', tipo: 'select', opcoes: [['cartao', 'Cartão de contato (um só)'], ['texto', 'Texto com nome e número (um ou mais)']] },
      { k: 'contatos', rot: 'Contatos que vão junto (cadastro em Técnicos e contatos)', tipo: 'contatos', largo: true },
    ] : [], [
      { k: 'ordem', rot: 'Ordem na lista de itens', tipo: 'num', dica: 'A ordem dentro de um menu é definida no próprio menu (área Menus, abaixo).' },
      { k: 'ativo', rot: 'Ativo', tipo: 'check', texto: 'o bot pode mandar este item' },
    ]), novo ? { titulo: '', texto: '', palavras: '', ordem: (f.itens.length ? Math.max.apply(null, f.itens.map(function (x) { return x.ordem; })) + 1 : 1), ativo: true, arquivo: null, formato: 'cartao', contatos: [] }
      : { titulo: i.titulo, texto: i.texto, palavras: i.palavras.join(', '), ordem: i.ordem, ativo: i.ativo, arquivo: i.arquivo_nome ? { nome: i.arquivo_nome, bytes: i.bytes } : null, formato: i.formato, contatos: i.contatos },
    function (d) {
      var a = d.arquivo || {};
      var corpo = { id: novo ? 0 : i.id, titulo: d.titulo, texto: d.texto, palavras: d.palavras, ordem: d.ordem, ativo: d.ativo, remover_pdf: !!a.remover };
      if (a.pdf) corpo.pdf = a.pdf;
      if (temC) { corpo.formato = d.formato; corpo.contatos = d.contatos; }
      return post('fac_item_salvar', { dados: corpo }).then(function (j) {
        if (j.ok) j.msg = 'Item "' + d.titulo + '" ' + (novo ? 'criado.' : 'salvo.') + ' O bot usa na próxima mensagem.' + (novo && f.menus ? ' Para ele aparecer numa lista numerada, acrescente-o em um menu.' : '');
        return j;
      });
    });
  }

  function facContatosCel(i) {
    var l = arr(i.contatos).map(facContato).filter(Boolean);
    if (!l.length) return '—';
    var s = el('span', null, (i.formato === 'texto' ? 'texto: ' : 'cartão: ') + facCorta(l.map(function (c) { return c.nome; }).join(', '), 50));
    s.title = l.map(function (c) { return setorRot(c.setor) + ' · ' + c.nome + (c.ativo ? '' : ' (inativo)'); }).join('\n');
    return s;
  }

  function facItens(f) {
    var ed = pode('fac', 'editar'), ex = pode('fac', 'excluir');
    barra('pbot-fac-itens', 'Novo item', ed ? function () { formFacItem(null); } : null);
    tabelaPag($('pbot-fac-itens'), ['Ordem', 'Item', 'Palavras', 'Texto enviado', 'PDF', 'Contatos', 'Enviados', 'Ativo'].concat(ed || ex ? [''] : []),
      arr(f.itens), function (i) {
        var at = botao('ico', i.ativo ? 'ti-toggle-right-filled' : 'ti-toggle-left', null, i.ativo ? 'Desativar' : 'Ativar');
        at.style.color = i.ativo ? '#16a34a' : '#64748b'; at.setAttribute('data-ligar', i.id);
        if (ed) at.addEventListener('click', function () {
          at.disabled = true;
          post('fac_item_ligar', { id: i.id, ativo: !i.ativo }).then(function (j) { if (!j.ok) { avisoTopo(false, j.erro); at.disabled = false; return; } avisoTopo(true, '"' + i.titulo + '" ' + (i.ativo ? 'desativado' : 'ativado') + '.'); carregar(); });
        }); else at.disabled = true;
        var l = [i.ordem, i.titulo, i.palavras.join(', '), facCorta(i.texto, 90), i.arquivo_nome ? i.arquivo_nome + ' · ' + facMB(i.bytes) : pill('só texto', '#64748b'), facContatosCel(i), i.enviados, at];
        if (ed || ex) l.push(acoesLinha(ed, ex, function () { formFacItem(i); }, function (x) { excluirEm('fac_item_excluir', { id: i.id }, 'Item "' + i.titulo + '" excluído.', x); }, i.titulo));
        return l;
      }, 'Nenhum item. Clique em "Novo item" para cadastrar o primeiro manual.');
  }

  // ---------------------------------------------------------------- 0.6.1: menus numerados do FAC
  function facAlvo(o) {
    var f = dados.fac;
    var l = o.a ? arr(f.itens) : arr(f.menus), id = o.a || o.m;
    var x = l.filter(function (i) { return i.id === id; })[0];
    return x ? { nome: o.a ? x.titulo : x.nome, ativo: x.ativo, menu: !o.a } : null;
  }

  /** Campo "opções" do formulário: linhas ordenadas (destino + texto opcional) e a prévia da mensagem. */
  function editorOpcoes(c, valor, grade) {
    var f = dados.fac;
    var cx = el('div', 'pbot-opcoes'), lista = el('div', 'pbot-opcoes-lista'), previa = el('div', 'pbot-previa');
    var mais = botao('', 'ti-plus', 'Acrescentar opção');
    function nomeDe(v) { if (!v) return null; var o = {}; o[v.charAt(0)] = +v.slice(2); return facAlvo(o); }
    function linhasOp() { return Array.prototype.slice.call(lista.children); }
    function atualizar() {
      var ls = linhasOp(), n = 0, txt = [];
      ls.forEach(function (r, i) {
        var s = r.querySelector('select'), t = r.querySelector('input'), alvo = nomeDe(s.value);
        r.querySelector('.pbot-opcao-n').textContent = (i + 1) + '.';
        t.placeholder = alvo ? alvo.nome : 'texto da opção';
        r.querySelector('[data-sobe]').disabled = i === 0;
        r.querySelector('[data-desce]').disabled = i === ls.length - 1;
        if (alvo && alvo.ativo) { n++; txt.push(n + ' - ' + (t.value.trim() || alvo.nome)); }
      });
      var campo = grade.querySelector('[data-k="texto"] textarea'), abre = campo ? campo.value.trim() : '';
      if (abre && abre.indexOf('🤖') !== 0) abre = '🤖 FAC: ' + abre;
      previa.textContent = txt.length ? (abre ? abre + '\n' : '') + txt.join('\n') + '\nResponda com o número.' : 'Sem opção ativa: o bot não responde nada.';
      mais.disabled = ls.length >= 20;
    }
    function linha(o) {
      var r = el('div', 'pbot-opcao');
      r.appendChild(el('span', 'pbot-opcao-n'));
      var s = el('select', 'form-select form-select-sm');
      var vazio = el('option', null, '— o que esta opção abre —'); vazio.value = ''; s.appendChild(vazio);
      var grupo = function (rot, itens, p, nome) {
        if (!itens.length) return;
        var g = el('optgroup'); g.label = rot;
        itens.forEach(function (i) { var op = el('option', null, i[nome] + (i.ativo ? '' : ' (desativado)')); op.value = p + ':' + i.id; g.appendChild(op); });
        s.appendChild(g);
      };
      grupo('Itens (texto e PDF)', arr(f.itens), 'a', 'titulo');
      grupo('Outro menu', arr(f.menus).filter(function (m) { return m.id !== c.menu_id; }), 'm', 'nome');
      s.value = o.a ? 'a:' + o.a : (o.m ? 'm:' + o.m : '');
      var t = el('input', 'form-control form-control-sm'); t.value = o.rotulo || ''; t.maxLength = 60; t.title = 'Texto que aparece na lista (vazio = nome do item ou do menu)';
      var sobe = botao('ico', 'ti-arrow-up', null, 'Subir'), desce = botao('ico', 'ti-arrow-down', null, 'Descer'), tira = botao('ico perigo', 'ti-x', null, 'Tirar do menu');
      sobe.setAttribute('data-sobe', '1'); desce.setAttribute('data-desce', '1'); tira.setAttribute('data-tira', '1');
      sobe.addEventListener('click', function () { if (r.previousSibling) lista.insertBefore(r, r.previousSibling); atualizar(); });
      desce.addEventListener('click', function () { if (r.nextSibling) lista.insertBefore(r.nextSibling, r); atualizar(); });
      tira.addEventListener('click', function () { r.remove(); atualizar(); });
      s.addEventListener('change', atualizar); t.addEventListener('input', atualizar);
      r.appendChild(s); r.appendChild(t); r.appendChild(sobe); r.appendChild(desce); r.appendChild(tira);
      lista.appendChild(r);
    }
    (valor.length ? valor : [{}]).forEach(linha);
    mais.addEventListener('click', function () { linha({}); atualizar(); });
    cx.appendChild(lista); cx.appendChild(mais);
    cx.appendChild(el('div', 'pbot-sub', 'Como a pessoa recebe:')); cx.appendChild(previa);
    var campo = grade.querySelector('[data-k="texto"] textarea'); if (campo) campo.addEventListener('input', atualizar);
    cx._ler = function () {
      return linhasOp().map(function (r) {
        var v = r.querySelector('select').value, o = { rotulo: r.querySelector('input').value.trim() };
        if (v) o[v.charAt(0)] = +v.slice(2);
        return o;
      }).filter(function (o) { return o.a || o.m || o.rotulo; });   // linha em branco não conta
    };
    atualizar();
    return cx;
  }

  function formFacMenu(m) {
    var f = dados.fac, novo = !m;
    return formulario(novo ? 'Novo menu do FAC' : 'Editar menu ' + m.nome, [
      { k: 'nome', rot: 'Nome do menu', tipo: 'text', largo: true, dica: 'Para vocês, e é o texto da opção quando este menu entra dentro de outro (ex.: Roteadores).' },
      { k: 'gatilhos', rot: 'Mensagens de gatilho (separadas por vírgula)', tipo: 'lista', linhas: 3, largo: true,
        dica: 'O que a pessoa escreve para receber este menu: como configurar, roteador. Vale como pedaço da mensagem, sem acento nem maiúscula. Vazio = só abre de dentro de outro menu.' },
      { k: 'texto', rot: 'Texto de abertura', tipo: 'textarea', linhas: 2, largo: true, max: 1000, dica: 'Vem antes da lista numerada. O bot põe o "Responda com o número." no fim.' },
      { k: 'opcoes', rot: 'Opções, na ordem', tipo: 'opcoes', largo: true, menu_id: novo ? 0 : m.id },
      { k: 'ordem', rot: 'Ordem na lista de menus', tipo: 'num' },
      { k: 'ativo', rot: 'Ativo', tipo: 'check', texto: 'o bot pode mandar este menu' },
    ], novo ? { nome: '', gatilhos: '', texto: '🤖 FAC: Qual equipamento?', opcoes: [], ordem: (f.menus.length ? Math.max.apply(null, f.menus.map(function (x) { return x.ordem; })) + 1 : 1), ativo: true }
      : { nome: m.nome, gatilhos: m.gatilhos.join(', '), texto: m.texto, opcoes: m.opcoes, ordem: m.ordem, ativo: m.ativo },
    function (d) {
      var corpo = { id: novo ? 0 : m.id, nome: d.nome, gatilhos: d.gatilhos, texto: d.texto, opcoes: d.opcoes, ordem: d.ordem, ativo: d.ativo };
      return post('fac_menu_salvar', { dados: corpo }).then(function (j) { if (j.ok) j.msg = 'Menu "' + d.nome + '" ' + (novo ? 'criado.' : 'salvo.') + ' O bot usa na próxima mensagem.'; return j; });
    });
  }

  function facMenus(f) {
    if (!$('pbot-fac-menus')) return;
    var ed = pode('fac', 'editar'), ex = pode('fac', 'excluir'), tem = !!f.menus;
    barra('pbot-fac-menus', 'Novo menu', ed && tem ? function () { formFacMenu(null); } : null);
    var dentro = {};   // menus que alguém abre como submenu
    arr(f.menus).forEach(function (m) { if (m.ativo) m.opcoes.forEach(function (o) { if (o.m) dentro[o.m] = true; }); });
    tabelaPag($('pbot-fac-menus'), ['Ordem', 'Menu', 'Mensagens de gatilho', 'Abertura', 'Opções', 'Ativo'].concat(ed || ex ? [''] : []),
      arr(f.menus), function (m) {
        var at = botao('ico', m.ativo ? 'ti-toggle-right-filled' : 'ti-toggle-left', null, m.ativo ? 'Desativar' : 'Ativar');
        at.style.color = m.ativo ? '#16a34a' : '#64748b'; at.setAttribute('data-ligar-menu', m.id);
        if (ed) at.addEventListener('click', function () {
          at.disabled = true;
          post('fac_menu_ligar', { id: m.id, ativo: !m.ativo }).then(function (j) { if (!j.ok) { avisoTopo(false, j.erro); at.disabled = false; return; } avisoTopo(true, 'Menu "' + m.nome + '" ' + (m.ativo ? 'desativado' : 'ativado') + '.'); carregar(); });
        }); else at.disabled = true;
        var gat;
        if (m.gatilhos.length) { gat = el('span', null, facCorta(m.gatilhos.join(', '), 90)); gat.title = m.gatilhos.join(', '); }
        else gat = dentro[m.id] ? pill('só dentro de outro menu', '#64748b') : pill('sem gatilho: nunca abre', '#d97706');
        var ops = el('div', 'pbot-menu-ops'), n = 0;
        m.opcoes.forEach(function (o) {
          var a = facAlvo(o); if (!a) return;
          var nome = (o.rotulo || a.nome) + (a.menu ? ' ▸ menu' : '');
          if (a.ativo) { n++; ops.appendChild(el('div', null, n + ' - ' + nome)); }
          else ops.appendChild(el('div', 'pbot-sub', nome + ' (desativado: não aparece)'));
        });
        if (!n) ops.appendChild(pill('sem opção ativa: o bot não responde', '#d97706'));
        var l = [m.ordem, m.nome, gat, facCorta(m.texto, 60), ops, at];
        if (ed || ex) l.push(acoesLinha(ed, ex, function () { formFacMenu(m); }, function (x) { excluirEm('fac_menu_excluir', { id: m.id }, 'Menu "' + m.nome + '" excluído.', x); }, 'menu ' + m.nome));
        return l;
      }, tem ? 'Nenhum menu. Clique em "Novo menu" para criar uma lista numerada.' : 'As tabelas de menus ainda não existem no banco do bot: rode o banco/04_fac_menus.sql do whatsapp-ixc 0.6.8.');
  }

  function facLiberados(f) {
    var ed = pode('fac', 'editar'), ex = pode('fac', 'excluir'), alvo = $('pbot-fac-liberar');
    alvo.textContent = '';
    if (ed) {
      var linha = el('div', 'pbot-op-confirma');
      var nm = el('input', 'form-control form-control-sm'); nm.placeholder = 'Nome (opcional)'; nm.setAttribute('data-lib-nome', '1');
      var fn = el('input', 'form-control form-control-sm'); fn.placeholder = 'WhatsApp com DDD'; fn.setAttribute('data-lib-fone', '1');
      var bt = botao('pri', 'ti-plus', 'Liberar número'), ret = el('div', 'pbot-retorno');
      bt.addEventListener('click', function () {
        bt.disabled = true;
        post('fac_liberar', { fone: fn.value, nome: nm.value }).then(function (j) {
          bt.disabled = false;
          if (!j.ok) { aviso(ret, false, j.erro); return; }
          avisoTopo(true, fone(j.liberado.fone) + ' liberado para o FAC (vale no modo LISTA).'); carregar();
        });
      });
      linha.appendChild(nm); linha.appendChild(fn); linha.appendChild(bt); alvo.appendChild(linha); alvo.appendChild(ret);
    }
    tabelaPag($('pbot-fac-liberados'), ['Nome', 'WhatsApp', 'Liberado por', 'Em'].concat(ex ? [''] : []),
      arr(f.liberados), function (n) {
        var l = [n.nome || '—', fone(n.fone), n.por, n.em];
        if (ex) l.push(acoesLinha(false, true, null, function (x) { excluirEm('fac_liberado_remover', { fone: n.fone }, fone(n.fone) + ' removido da lista.', x); }, n.nome || fone(n.fone)));
        return l;
      }, 'Nenhum número liberado. No modo LISTA o FAC atende só os técnicos cadastrados.');
  }

  function facLog(f) {
    tabelaPag($('pbot-fac-log'), ['Quando', 'Número', 'Item', 'Resultado', 'Motivo', 'Pergunta'],
      arr(f.log), function (e) { return [e.em, fone(e.fone) || e.fone, e.item || '—', pill(e.status, FAC_ST[e.status]), facCorta(e.motivo, 80), facCorta(e.pergunta, 60)]; },
      'Nenhuma resposta registrada ainda.');
  }

  function fac() {
    if (!$('pbot-fac-modo') || !dados.fac) return;
    var f = dados.fac;
    if (!f.instalado) {
      $('pbot-fac-modo').textContent = '';
      var av = el('div', 'pbot-aviso'); av.appendChild(el('i', 'ti ti-database-off'));
      av.appendChild(el('div', null, 'As tabelas do FAC ainda não existem no banco do bot. Rode o banco/03_fac.sql do whatsapp-ixc e, depois, o painelbot/sql/02-usuario-painel.sql.'));
      $('pbot-fac-modo').appendChild(av); return;
    }
    facModoCard(f); facItens(f); facMenus(f); facLiberados(f); facLog(f);
  }

  function render() { aplicarExemplosBot(); operacao(); geral(); shoppings(); tecnicos(); contatos(); msgLista(); variaveis(); variaveisBot(); parametros(); fac(); eventos(); }

  // ---------------------------------------------------------------- abas e carga
  Array.prototype.forEach.call(raiz.querySelectorAll('.pbot-abas [data-sec]'), function (b) {
    b.addEventListener('click', function () {
      var sec = b.getAttribute('data-sec');
      Array.prototype.forEach.call(raiz.querySelectorAll('.pbot-abas [data-sec]'), function (x) { var a = x === b; x.classList.toggle('ativa', a); x.setAttribute('aria-selected', a ? 'true' : 'false'); });
      Array.prototype.forEach.call(raiz.querySelectorAll('section.pbot-sec'), function (s) { s.hidden = s.getAttribute('data-sec') !== sec; });
    });
  });
  [['pbot-busca-loc', shoppings], ['pbot-busca-tec', tecnicos], ['pbot-busca-msg', msgLista]].forEach(function (p) {
    var i = $(p[0]); if (i) i.addEventListener('input', function () { if (dados) p[1](); });
  });

  function carregar() {
    var st = $('pbot-status'), er = $('pbot-erro');
    st.textContent = 'carregando…';
    return fetch(API + '?acao=tudo', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().catch(function () { return { ok: false, erro: 'Resposta inválida do servidor (HTTP ' + r.status + ').' }; }); })
      .then(function (j) {
        if (!j || !j.ok) { er.hidden = false; er.textContent = (j && j.erro) || 'Não foi possível ler o banco do bot.'; st.textContent = 'sem dados'; return; }
        er.hidden = true; dados = j; render();
        st.textContent = 'lido às ' + (j.hora || '');
      })
      .catch(function (e) { er.hidden = false; er.textContent = 'Falha de rede: ' + e.message; st.textContent = 'sem dados'; });
  }
  window.pbot = { dados: function () { return dados; }, recarregar: carregar, testarFrase: testarFrase, conferirFrase: conferirFrase };
  carregar();
})();
