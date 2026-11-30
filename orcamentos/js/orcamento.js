/*
 * Plugin Orçamentos para GLPI — tela de montagem (porta de public/app.js).
 * A conta oficial é a do PHP (Calculo.php); aqui ela é repetida só para
 * mostrar os totais enquanto o vendedor monta. Ao salvar, manda os itens
 * e o PHP recalcula e grava.
 * Autor: SCDell
 */
(function () {
  'use strict';
  const app = document.getElementById('orc-app');
  if (!app) return;
  const $ = (id) => document.getElementById(id);
  const podeEditar = app.dataset.podeEditar === '1';
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  const arred = (n) => Math.round(n * 100) / 100;
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // --- regras de preço (iguais a Calculo.php / app.js) ---
  const FORMAS = { vista: 'À vista', parcelado: 'Parcelado 6x', locacao: 'Locação + Plano Basic' };
  const temPreco = (v) => v !== null && v !== undefined && v !== '';
  const comPlano = () => $('orc-plano-sim').checked;
  function precoBase(p, forma) {
    p = p || {};
    if (forma === 'vista') return comPlano() ? p.comPlano : p.semPlano;
    if (forma === 'parcelado') return p.parcelado;
    if (forma === 'locacao') return comPlano() ? p.locacao : null;
    return null;
  }
  const formasDisp = (p) => Object.keys(FORMAS).filter((f) => temPreco(precoBase(p, f)));
  function aplicarPreco(i) {
    const disp = formasDisp(i.precos);
    i.aviso = '';
    if (!disp.length) {
      Object.assign(i, { forma: 'vista', valor: 0, texto: '', cobranca: 'vista',
        aviso: 'Sem preço para cliente ' + (comPlano() ? 'com plano mensal' : 'sem plano mensal') });
      return i;
    }
    if (!disp.includes(i.forma)) {
      if (i.forma) i.aviso = '"' + FORMAS[i.forma] + '" não existe para este item — trocado para ' + FORMAS[disp[0]];
      i.forma = disp[0];
    }
    const v = precoBase(i.precos, i.forma);
    i.valor = typeof v === 'number' ? v : 0;
    i.texto = typeof v === 'number' ? '' : String(v);
    i.cobranca = i.forma === 'locacao' ? 'mensal' : i.forma;
    return i;
  }
  const totalItem = (i) => arred(i.qtd * i.valor * (1 - (i.desconto || 0) / 100));
  const sufixo = (i) => (i.cobranca === 'mensal' ? '/mês' : '');

  let produtos = [];
  let carrinho = [];

  // --- catálogo ---
  async function carregarCatalogo() {
    try {
      const r = await fetch(app.dataset.catalogo, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      produtos = await r.json();
    } catch (e) { produtos = []; }
    $('orc-catalogo-vazio').hidden = produtos.length > 0;
    renderGrade();
  }
  function renderGrade() {
    const termo = semAcento($('orc-busca').value.trim());
    const grade = $('orc-grade');
    grade.innerHTML = '';
    produtos
      .filter((p) => !termo || semAcento(p.codigo + ' ' + p.nome + ' ' + (p.categoria || '')).includes(termo))
      .forEach((p) => {
        const col = document.createElement('div');
        col.className = 'col-12';
        const foto = p.foto_url ? '<img src="' + esc(p.foto_url) + '" style="width:48px;height:48px;object-fit:contain" class="rounded border bg-white me-2">'
          : '<span class="avatar me-2"><i class="ti ti-photo-off"></i></span>';
        col.innerHTML = '<div class="d-flex align-items-center border rounded p-2">' + foto +
          '<div class="flex-fill"><div class="fw-bold small">' + esc(p.nome) + '</div>' +
          '<div class="text-muted small">' + esc(p.codigo) + (p.categoria ? ' · ' + esc(p.categoria) : '') + '</div></div>' +
          (podeEditar ? '<button type="button" class="btn btn-sm btn-outline-primary" data-add="' + esc(p.codigo) + '">+</button>' : '') + '</div>';
        grade.appendChild(col);
      });
  }

  function addProduto(codigo) {
    const p = produtos.find((x) => String(x.codigo) === String(codigo));
    if (!p) return;
    const existe = carrinho.find((i) => i.codigo === p.codigo);
    if (existe) { existe.qtd += 1; }
    else {
      carrinho.push(aplicarPreco({ codigo: p.codigo, nome: p.nome, foto: p.foto || '', descricao: p.descricao || '',
        unidade: p.unidade || '', tipo: p.tipo || '', categoria: p.categoria || '',
        precos: Object.assign({ semPlano: null, comPlano: null, parcelado: null, locacao: null }, p.precos || {}),
        forma: '', qtd: 1, desconto: 0 }));
    }
    atualizar();
  }

  // --- carrinho e totais ---
  function atualizar() {
    carrinho.forEach(aplicarPreco);
    const car = $('orc-carrinho');
    car.innerHTML = '';
    if (!carrinho.length) {
      car.innerHTML = '<p class="text-muted">' + (podeEditar ? 'Clique em + nos produtos ao lado.' : 'Sem itens.') + '</p>';
    }
    carrinho.forEach((i, n) => {
      const disp = formasDisp(i.precos);
      const opcoes = (disp.length ? disp : ['vista']).map((f) =>
        '<option value="' + f + '"' + (f === i.forma ? ' selected' : '') + '>' + FORMAS[f] + '</option>').join('');
      const div = document.createElement('div');
      div.className = 'border rounded p-2 mb-2';
      div.innerHTML =
        '<div class="d-flex align-items-start gap-2">' +
          '<div class="flex-fill"><div class="fw-bold small">' + esc(i.nome) + '</div>' +
          '<div class="text-muted small">' + esc(i.codigo) + '</div>' +
          (i.aviso ? '<div class="text-warning small">' + esc(i.aviso) + '</div>' : '') + '</div>' +
          (podeEditar ? '<button type="button" class="btn btn-sm btn-ghost-danger" data-del="' + n + '"><i class="ti ti-trash"></i></button>' : '') +
        '</div>' +
        '<div class="row g-1 mt-1 align-items-center">' +
          '<div class="col-4"><select class="form-select form-select-sm" data-forma="' + n + '"' + (disp.length < 2 ? ' disabled' : '') + '>' + opcoes + '</select></div>' +
          '<div class="col-3"><div class="input-group input-group-sm"><span class="input-group-text">x</span><input type="number" min="0" step="1" class="form-control" value="' + i.qtd + '" data-qtd="' + n + '"></div></div>' +
          '<div class="col-3"><div class="input-group input-group-sm"><input type="number" min="0" max="100" step="1" class="form-control" value="' + (i.desconto || 0) + '" data-desc="' + n + '"><span class="input-group-text">%</span></div></div>' +
          '<div class="col-2 text-end small fw-bold">' + (i.texto ? esc(i.texto) : brl(totalItem(i)) + sufixo(i)) + '</div>' +
        '</div>';
      car.appendChild(div);
    });
    $('orc-qtd').textContent = carrinho.length;
    $('orc-forma-todos-box').hidden = carrinho.length === 0 || !podeEditar;

    // totais (mesma conta do PHP)
    const soma = (c) => arred(carrinho.filter((i) => i.cobranca === c).reduce((s, i) => s + totalItem(i), 0));
    const subtotal = soma('vista');
    const tipo = $('desc_tipo').value === 'R$' ? 'R$' : '%';
    const v = Math.max(0, num($('desc_valor').value));
    const desc = arred(Math.min(subtotal, tipo === '%' ? subtotal * v / 100 : v));
    const parcelado = soma('parcelado');
    const mensal = soma('mensal');
    $('orc-subtotal').textContent = brl(subtotal);
    $('orc-desconto').textContent = '- ' + brl(desc);
    $('orc-total').textContent = brl(subtotal - desc);
    $('orc-parcelado').textContent = brl(parcelado);
    $('orc-mensal').textContent = brl(mensal) + '/mês';
    $('orc-l-subtotal').hidden = desc <= 0;
    $('orc-l-desconto').hidden = desc <= 0;
    $('orc-l-parcelado').hidden = parcelado <= 0;
    $('orc-l-mensal').hidden = mensal <= 0;
  }

  // --- eventos ---
  $('orc-busca').addEventListener('input', renderGrade);
  $('orc-grade').addEventListener('click', (e) => { const b = e.target.closest('[data-add]'); if (b) addProduto(b.dataset.add); });
  $('orc-carrinho').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { carrinho.splice(+b.dataset.del, 1); atualizar(); } });
  $('orc-carrinho').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.forma != null) carrinho[+t.dataset.forma].forma = t.value;
    if (t.dataset.qtd != null) carrinho[+t.dataset.qtd].qtd = Math.max(0, num(t.value));
    if (t.dataset.desc != null) carrinho[+t.dataset.desc].desconto = Math.min(100, Math.max(0, num(t.value)));
    atualizar();
  });
  document.querySelectorAll('input[name="orc-plano"]').forEach((r) => r.addEventListener('change', atualizar));
  $('desc_valor').addEventListener('input', atualizar);
  $('desc_tipo').addEventListener('change', atualizar);
  $('orc-aplicar-todos').addEventListener('click', () => {
    const f = $('orc-forma-todos').value;
    carrinho.forEach((i) => { if (formasDisp(i.precos).includes(f)) i.forma = f; });
    atualizar();
  });

  // --- salvar ---
  if (podeEditar) $('orc-salvar').addEventListener('click', salvar);
  async function salvar() {
    if (!$('cli_nome').value.trim()) { $('cli_nome').focus(); alert('Informe o nome do cliente.'); return; }
    const btn = $('orc-salvar'); btn.disabled = true;
    const dados = new FormData();
    dados.append('_glpi_csrf_token', $('orc-csrf').value);
    dados.append('id', app.dataset.id);
    dados.append('name', $('cli_nome').value);
    dados.append('cliente_documento', $('cli_documento').value);
    dados.append('cliente_contato', $('cli_contato').value);
    dados.append('cliente_telefone', $('cli_telefone').value);
    dados.append('cliente_email', $('cli_email').value);
    dados.append('cliente_endereco', $('cli_endereco').value);
    dados.append('validade_dias', $('cond_validade').value);
    dados.append('pagamento', $('cond_pagamento').value);
    dados.append('prazo_entrega', $('cond_prazo').value);
    dados.append('observacoes', $('cond_obs').value);
    dados.append('com_plano', comPlano() ? '1' : '0');
    dados.append('desconto_tipo', $('desc_tipo').value);
    dados.append('desconto_valor', $('desc_valor').value);
    const ent = document.querySelector('[name="entities_id"]'); if (ent) dados.append('entities_id', ent.value);
    const tic = document.querySelector('[name="tickets_id"]'); if (tic) dados.append('tickets_id', tic.value || '0');
    dados.append('_itens', JSON.stringify(carrinho.map((i) => ({
      codigo: i.codigo, nome: i.nome, foto: i.foto, descricao: i.descricao, unidade: i.unidade,
      tipo: i.tipo, categoria: i.categoria, precos: i.precos, forma: i.forma, qtd: i.qtd, desconto: i.desconto,
    }))));
    dados.append(app.dataset.id > 0 ? 'update' : 'add', '1');
    try {
      const r = await fetch(app.dataset.salvar, { method: 'POST', body: dados,
        headers: { 'X-Requested-With': 'XMLHttpRequest', 'X-GLPI-CSRF-Token': $('orc-csrf').value } });
      const j = await r.json();
      if (j.ok) { window.location = app.dataset.lista; }
      else { alert(j.erro || 'Não foi possível salvar.'); btn.disabled = false; }
    } catch (e) { alert('Erro de rede ao salvar.'); btn.disabled = false; }
  }

  // --- início: carrega itens de um orçamento em edição ---
  try {
    const ini = JSON.parse($('orc-dados-iniciais').textContent || '[]');
    carrinho = ini.map((i) => aplicarPreco(Object.assign({ forma: i.forma || '', qtd: 1, desconto: 0 }, i)));
  } catch (e) { carrinho = []; }
  carregarCatalogo().then(atualizar);
  atualizar();
})();
