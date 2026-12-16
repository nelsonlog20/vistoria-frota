import { api } from '../api.js';
import { estado } from '../estado.js';
import { lerRascunho, salvarRascunho, apagarRascunho, enviarVistoria } from '../local.js';
import {
  html, render, $, $$, avisar, dataHora, km, normalizarPlaca, placaValida, formatarPlaca, uuid,
  comprimirFoto, tirarFoto, urlDoBlob, abrirModal, confirmar, PECAS, PROBLEMAS, TIPOS, FOTOS,
} from '../util.js';
import { lerPlaca } from '../ocr.js';
import { modeloDoTipo, acharVista, svgVista, pontoNoDesenho, legendaDiagrama } from '../diagramas.js';

const ETAPAS = ['Placa', 'Veículo', 'Fotos', 'Avarias'];

function novoRascunho() {
  return {
    id_cliente: uuid(), iniciada_em: new Date().toISOString(), etapa: 1,
    placa: '', unidade: estado.usuario.unidade || '', tipo_veiculo: 'Carro/Utilitário', marca: '', modelo: '',
    ano_modelo: '', numero_frota: '', hodometro: '', observacoes: '', fotos: {}, avarias: [],
    existentes: [], conferidas: {}, ultima: null, consultada: '', no_cadastro: null,
  };
}

export async function telaNova(el) {
  const uid = estado.usuario.id;
  let r = (await lerRascunho(uid)) || novoRascunho();
  const salvar = () => salvarRascunho(uid, r).catch(() => avisar('Não foi possível guardar o rascunho neste aparelho.'));
  // Placas do cadastro: confirmam a leitura da placa por foto (sem conexão, a leitura segue sem elas)
  let frota = null;
  api('/veiculos/placas').then(l => { frota = new Set(l); }).catch(() => {});

  function progresso() {
    return html`<div class="wizard-progress" aria-label="Etapas da vistoria">
      ${ETAPAS.map((nome, i) => html`${i ? html`<i></i>` : ''}<div class="wizard-progress-item ${r.etapa === i + 1 ? 'active' : ''} ${r.etapa > i + 1 ? 'done' : ''}"><span>${r.etapa > i + 1 ? '✓' : i + 1}</span><small>${nome}</small></div>`)}
    </div>`;
  }

  function cabecalhoTela() {
    return html`<div class="page-title"><div><h1>Nova vistoria</h1><p>Siga as quatro etapas para concluir a inspeção do veículo.</p></div>
      ${r.placa || Object.keys(r.fotos).length ? html`<button class="link" id="descartar" type="button">Descartar</button>` : ''}</div>
      ${r.erro_envio ? html`<div class="alerta">O servidor recusou o envio desta vistoria: <b>${r.erro_envio}</b> Corrija e salve de novo.</div>` : ''}
      ${progresso()}`;
  }

  // ---------- Etapa 1: placa ----------
  function etapa1() {
    return html`
      <article class="panel"><div class="step-kicker">ETAPA 1 DE 4</div><h2>Identificação do veículo</h2>
        <p>Fotografe a placa para o sistema ler os caracteres, ou digite. Vistoriador: <b>${estado.usuario.nome}</b>.</p>
        <button id="ler-placa" class="primary large largura-total" type="button">📷 ${r.fotos.placa ? 'Fotografar a placa de novo' : 'Fotografar e ler a placa'}</button>
        ${r.fotos.placa ? html`
          <div class="leitura-placa"><img src="${urlDoBlob(r.fotos.placa.blob)}" alt="Foto da placa">
            <div><b>${textoLeitura()}</b><small>Esta foto já vale como "Foto da placa" da etapa 3.</small></div></div>`
        : html`<p class="hint">Enquadre só a placa, de frente e bem perto. A foto também vale como "Foto da placa" da etapa 3.</p>`}
        <div class="ou">ou digite a placa</div>
        <div class="plate-row">
          <label>Placa do veículo<input id="placa" class="input-placa" value="${r.placa}" placeholder="ABC1D23" maxlength="8" autocapitalize="characters" autocomplete="off" inputmode="text"></label>
          <button id="consultar" class="secondary" type="button">Consultar</button>
        </div>
        <p id="status-placa" class="hint">${statusPlaca()}</p>
      </article>
      <div class="wizard-actions"><span></span><button id="avancar" class="primary large" type="button">Próxima etapa →</button></div>`;
  }
  function textoLeitura() {
    const l = r.leitura;
    if (!l) return 'Foto da placa salva.';
    if (l.falhou) return 'Não consegui ler a placa. Digite abaixo.';
    if (l.aproximada) return `Lida e ajustada pelo cadastro: ${formatarPlaca(l.placa)}. Confira.`;
    return l.cadastro ? `Lida: ${formatarPlaca(l.placa)} (encontrada no cadastro). Confira.` : `Lida: ${formatarPlaca(l.placa)}. Confira se está certa.`;
  }

  // Foto da placa: fica como foto obrigatória e passa pelo leitor (OCR) no próprio aparelho
  async function lerPlacaPorFoto(btn) {
    const arq = await tirarFoto();
    if (!arq) return;
    btn.disabled = true;
    const st = $('#status-placa');
    try {
      r.fotos.placa = { blob: await comprimirFoto(arq), tirada_em: new Date().toISOString() };
      await salvar();
    } catch (e) { avisar(e.message); btn.disabled = false; return; }
    st.textContent = 'Lendo a placa…';
    btn.textContent = 'Lendo a placa…';
    let res = null;
    try { res = await lerPlaca(arq, frota, t => { st.textContent = t; btn.textContent = t; }); }
    catch { res = null; }
    if (res?.placa) {
      r.leitura = { placa: res.placa, cadastro: res.cadastro, aproximada: res.aproximada };
      r.placa = res.placa;
      const campo = $('#placa');
      if (campo) campo.value = res.placa;
      await consultarPlaca();
    } else {
      r.leitura = { falhou: true };
    }
    salvar();
    desenhar();
  }

  function statusPlaca() {
    if (!r.consultada || r.consultada !== r.placa) return 'Informe a placa e toque em Consultar ou em Próxima etapa.';
    if (r.no_cadastro === null) return 'Sem conexão: preencha os dados do veículo manualmente.';
    return r.no_cadastro ? 'Veículo localizado no cadastro.' : 'Placa não encontrada no cadastro. Os dados serão preenchidos manualmente.';
  }
  async function consultarPlaca() {
    const campo = $('#placa');
    const placa = normalizarPlaca(campo ? campo.value : r.placa);
    if (campo) campo.value = placa;
    r.placa = placa;
    const st = $('#status-placa') || { set textContent(_) {} };
    if (!placaValida(placa)) { st.textContent = 'Confira a placa digitada (ex.: ABC1D23 ou ABC1234).'; return false; }
    if (r.consultada === placa) return true;
    st.textContent = 'Consultando…';
    try {
      const c = await api(`/veiculos/consulta/${placa}`);
      const v = c.veiculo;
      r.no_cadastro = Boolean(v);
      r.marca = v?.marca || ''; r.modelo = v?.modelo || ''; r.ano_modelo = v?.ano_modelo || '';
      r.tipo_veiculo = v?.tipo || 'Carro/Utilitário'; r.numero_frota = v?.numero_frota || '';
      r.unidade = v?.unidade || estado.usuario.unidade || '';
      r.existentes = c.avarias; r.conferidas = {}; r.ultima = c.ultima;
    } catch (e) {
      if (e.status === 401) return false;
      r.no_cadastro = null; r.existentes = []; r.conferidas = {}; r.ultima = null;
    }
    r.consultada = placa;
    salvar();
    st.textContent = statusPlaca();
    return true;
  }

  // ---------- Etapa 2: dados ----------
  function etapa2() {
    const ult = r.ultima;
    return html`
      <article class="panel"><div class="step-kicker">ETAPA 2 DE 4</div><h2>Dados do veículo</h2>
        <p>${r.no_cadastro ? 'Confira as informações do cadastro e corrija se necessário.' : 'Preencha os dados do veículo.'}</p>
        <div class="vehicle-identification"><span>PLACA</span><strong>${formatarPlaca(r.placa)}</strong></div>
        ${ult ? html`<p class="info">Última vistoria: ${dataHora(ult.concluida_em)} por ${ult.vistoriador} — ${km(ult.hodometro)}</p>` : ''}
        <div class="grid two">
          <label>Tipo de veículo<select id="tipo_veiculo">${TIPOS.map(t => html`<option ${t === r.tipo_veiculo ? 'selected' : ''}>${t}</option>`)}</select></label>
          <label>Marca<input id="marca" value="${r.marca}" placeholder="Marca"></label>
        </div>
        <div class="grid two">
          <label>Modelo<input id="modelo" value="${r.modelo}" placeholder="Modelo"></label>
          <label>Ano/modelo<input id="ano_modelo" value="${r.ano_modelo}" placeholder="Ex.: 2024" inputmode="numeric"></label>
        </div>
        <div class="grid two">
          <label>Número da frota<input id="numero_frota" value="${r.numero_frota}" placeholder="Número"></label>
          <label>Hodômetro (km) *<input id="hodometro" value="${r.hodometro}" inputmode="numeric" placeholder="Ex.: 125000" autocomplete="off"></label>
        </div>
      </article>
      <div class="wizard-actions"><button class="secondary" data-voltar type="button">← Voltar</button><button id="avancar" class="primary large" type="button">Próxima etapa →</button></div>`;
  }

  // ---------- Etapa 3: fotos ----------
  function etapa3() {
    const n = FOTOS.filter(([k]) => r.fotos[k]).length;
    return html`
      <article class="panel"><div class="step-kicker">ETAPA 3 DE 4</div>
        <div class="section-heading"><div><h2>Fotografias obrigatórias</h2><p>Toque em cada quadro para abrir a câmera.</p></div><span class="counter">${n} de 4</span></div>
        <div class="photo-grid">
          ${FOTOS.map(([k, titulo, dica]) => html`
            <button class="photo-card ${r.fotos[k] ? 'ok' : ''}" data-foto="${k}" type="button">
              ${r.fotos[k] ? html`<img class="photo-preview" src="${urlDoBlob(r.fotos[k].blob)}" alt="${titulo}">` : html`<span class="photo-preview vazio">📷</span>`}
              <span class="photo-info"><b>${titulo}</b><small>${r.fotos[k] ? `✓ Capturada — toque para refazer` : dica}</small></span>
            </button>`)}
        </div>
      </article>
      <div class="wizard-actions"><button class="secondary" data-voltar type="button">← Voltar</button><button id="avancar" class="primary large" type="button">Próxima etapa →</button></div>`;
  }

  // ---------- Etapa 4: avarias ----------
  const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const nomeVista = id => acharVista(id)?.nome || '';

  function painelExistentes(pendentes) {
    return html`
      <article class="panel">
        <div class="section-heading"><div><h2>Avarias já registradas neste veículo</h2><p>Confira cada uma: ela continua lá ou foi reparada?</p></div>
        <span class="counter ${pendentes ? 'pendente' : ''}">${pendentes ? `${pendentes} a conferir` : 'Conferidas'}</span></div>
        <div class="damage-list">
          ${r.existentes.map((a, i) => html`
            <div class="damage-item">
              <span class="num existente">${LETRAS[i] || '•'}</span>
              ${a.foto_id ? html`<img src="/api/fotos/${a.foto_id}" alt="" loading="lazy">` : html`<span class="thumb-vazio">—</span>`}
              <div><b>${a.peca} — ${a.problema}</b><small>Registrada em ${dataHora(a.registrada_em)} por ${a.registrada_por || '—'}${a.vista ? ` · ${nomeVista(a.vista)}` : ''}${a.observacao ? ` · ${a.observacao}` : ''}</small>
                <div class="escolha">
                  <button type="button" class="chip ${r.conferidas[a.origem_id] === 'continua' ? 'sel' : ''}" data-conferir="${a.origem_id}" data-valor="continua">Continua</button>
                  <button type="button" class="chip ${r.conferidas[a.origem_id] === 'reparada' ? 'sel' : ''}" data-conferir="${a.origem_id}" data-valor="reparada">Foi reparada</button>
                </div>
              </div>
            </div>`)}
        </div>
      </article>`;
  }

  function listaNovas() {
    return html`<div class="damage-list">
      ${r.avarias.length ? r.avarias.map((a, i) => html`
        <div class="damage-item">
          <span class="num">${i + 1}</span>
          <img src="${urlDoBlob(a.blob)}" alt="">
          <div><b>${a.peca} — ${a.problema}</b><small>${a.vista ? `${nomeVista(a.vista)} · ` : ''}${a.observacao || 'Sem observações'}</small></div>
          <button class="secondary" data-remover="${i}" type="button">Excluir</button>
        </div>`) : html`<p class="empty">Nenhuma avaria nova registrada.</p>`}
    </div>`;
  }

  function etapa4() {
    const pendentes = r.existentes.filter(a => !r.conferidas[a.origem_id]).length;
    const modelo = modeloDoTipo(r.tipo_veiculo);
    let painelNovas;
    if (modelo) {
      const vista = modelo.vistas.find(v => v.id === r.vista_atual) || modelo.vistas[0];
      const pinos = [
        ...r.existentes.map((a, i) => ({ a, i })).filter(({ a }) => a.vista === vista.id && a.pos_x != null && r.conferidas[a.origem_id] !== 'reparada')
          .map(({ a, i }) => ({ x: a.pos_x, y: a.pos_y, n: LETRAS[i] || '•', tipo: 'existente' })),
        ...r.avarias.map((a, i) => ({ a, i })).filter(({ a }) => a.vista === vista.id)
          .map(({ a, i }) => ({ x: a.pos_x, y: a.pos_y, n: i + 1, tipo: 'nova' })),
      ];
      painelNovas = html`
        <article class="panel"><div class="step-kicker">ETAPA 4 DE 4</div>
          <div class="section-heading"><div><h2>Avarias do ${modelo.nome}</h2><p>Escolha a vista e toque na parte danificada do desenho.</p></div>
            <span class="counter">${r.avarias.length} nova(s)</span></div>
          <div class="vistas">${modelo.vistas.map(v => {
            const n = r.avarias.filter(a => a.vista === v.id).length;
            return html`<button type="button" class="chip ${v.id === vista.id ? 'sel' : ''}" data-vista-tab="${v.id}">${v.nome}${n ? ` (${n})` : ''}</button>`;
          })}</div>
          <div class="diagrama">${svgVista(vista, pinos)}</div>
          ${vista.w > 500 ? html`<p class="hint so-celular">Arraste o desenho para os lados para ver o veículo inteiro.</p>` : ''}
          ${legendaDiagrama()}
          <div class="mt">${listaNovas()}</div>
          <button id="add-avaria" class="link mt" type="button">Registrar avaria sem marcar no desenho</button>
          <label class="mt">Observações gerais (opcional)<textarea id="observacoes" rows="2" placeholder="Ex.: veículo sujo, faltando triângulo…">${r.observacoes}</textarea></label>
        </article>`;
    } else {
      painelNovas = html`
        <article class="panel"><div class="step-kicker">ETAPA 4 DE 4</div>
          <div class="section-heading"><div><h2>Novas avarias</h2><p>Registre cada dano encontrado agora. Se não houver, siga para salvar.</p></div>
            <button id="add-avaria" class="primary" type="button">＋ Adicionar avaria</button></div>
          <p class="hint">O desenho para tocar nas avarias aparece quando o tipo de veículo (etapa 2) é Cavalo mecânico ou Carreta/Implemento.</p>
          ${listaNovas()}
          <label class="mt">Observações gerais (opcional)<textarea id="observacoes" rows="2" placeholder="Ex.: veículo sujo, faltando triângulo…">${r.observacoes}</textarea></label>
        </article>`;
    }
    return html`
      ${painelNovas}
      ${r.existentes.length ? painelExistentes(pendentes) : ''}
      <article class="panel final-summary"><h2>Conferência final</h2>
        <p><b>${formatarPlaca(r.placa)}</b> · ${[r.marca, r.modelo].filter(Boolean).join(' ') || 'Marca/modelo não informados'} · ${r.tipo_veiculo}${r.unidade ? ` · ${r.unidade}` : ''}</p>
        <p>Hodômetro: ${km(r.hodometro)} · Fotografias: ${FOTOS.filter(([k]) => r.fotos[k]).length} de 4</p>
        <p>Avarias: ${r.avarias.length} nova(s), ${r.existentes.filter(a => r.conferidas[a.origem_id] === 'continua').length} já existente(s) confirmada(s), ${r.existentes.filter(a => r.conferidas[a.origem_id] === 'reparada').length} reparada(s)</p>
      </article>
      <div class="wizard-actions"><button class="secondary" data-voltar type="button">← Voltar</button><button id="salvar" class="primary large" type="button">Salvar vistoria</button></div>`;
  }

  // Janela da avaria. Vinda do desenho, já traz a peça e o ponto tocado; o vistoriador só escolhe
  // o problema e tira a foto. A avaria em preenchimento fica no rascunho (r.avaria_pendente) desde
  // o primeiro toque: se o Android encerrar o app na câmera, a janela reabre como estava.
  const PRINCIPAIS = ['Amassado', 'Quebrado', 'Riscado'];
  function modalAvaria(local) {
    const p = (r.avaria_pendente ||= {
      peca: local?.peca || PECAS[0], problema: null, observacao: '', blob: null, tirada_em: null,
      vista: local?.vista || null, pos_x: local?.pos_x ?? null, pos_y: local?.pos_y ?? null,
    });
    salvar();
    const quadroFoto = () => (p.blob
      ? html`<img class="photo-preview" src="${urlDoBlob(p.blob)}" alt=""><span class="photo-info"><b>Foto da avaria</b><small>✓ Capturada — toque para refazer</small></span>`
      : html`<span class="photo-preview vazio">📷</span><span class="photo-info"><b>Foto da avaria *</b><small>Toque para fotografar</small></span>`);
    const chips = () => html`
      ${PROBLEMAS.filter(x => PRINCIPAIS.includes(x)).map(x => html`<button type="button" class="chip ${p.problema === x ? 'sel' : ''}" data-problema="${x}">${x}</button>`)}
      ${PROBLEMAS.filter(x => !PRINCIPAIS.includes(x)).map(x => html`<button type="button" class="chip mais ${p.problema === x ? 'sel' : ''}" data-problema="${x}">${x}</button>`)}`;
    let adicionada = false;
    abrirModal(html`
      <div class="section-heading"><h2>${p.vista ? p.peca : 'Registrar avaria'}</h2><button class="icon-button" data-fechar type="button" aria-label="Fechar">✕</button></div>
      ${p.vista ? html`<p class="peca-titulo">${nomeVista(p.vista)} · escolha o problema e fotografe</p>`
        : html`<label>Área / peça<select id="av-peca">${PECAS.map(x => html`<option ${x === p.peca ? 'selected' : ''}>${x}</option>`)}</select></label>`}
      <div class="problemas" id="av-problemas">${chips()}</div>
      <button class="photo-card largura-total ${p.blob ? 'ok' : ''}" id="av-foto" type="button">${quadroFoto()}</button>
      <label>Observações<textarea id="av-obs" rows="2" placeholder="Descreva a avaria (opcional)">${p.observacao}</textarea></label>
      <div class="modal-actions"><button class="secondary" data-fechar type="button">Cancelar</button><button class="primary" id="av-ok" type="button">Registrar avaria</button></div>`,
    (card, fechar) => {
      const guardarCampos = () => {
        const sel = $('#av-peca', card);
        if (sel) p.peca = sel.value;
        p.observacao = $('#av-obs', card).value;
        salvar();
      };
      $('#av-peca', card)?.addEventListener('change', guardarCampos);
      $('#av-obs', card).addEventListener('input', guardarCampos);
      $('#av-problemas', card).addEventListener('click', e => {
        const b = e.target.closest('[data-problema]');
        if (!b) return;
        p.problema = b.dataset.problema;
        salvar();
        render($('#av-problemas', card), chips());
      });
      $('#av-foto', card).onclick = async () => {
        const arq = await tirarFoto();
        if (!arq) return;
        try { p.blob = await comprimirFoto(arq); p.tirada_em = new Date().toISOString(); } catch (e) { avisar(e.message); return; }
        await salvar();
        $('#av-foto', card).classList.add('ok');
        render($('#av-foto', card), quadroFoto());
      };
      $('#av-ok', card).onclick = () => {
        guardarCampos();
        if (!p.problema) { avisar('Escolha o problema: amassado, quebrado, riscado…'); return; }
        if (!p.blob) { avisar('É obrigatório fotografar a avaria.'); return; }
        r.avarias.push({
          peca: p.peca, problema: p.problema, observacao: p.observacao.trim(), blob: p.blob, tirada_em: p.tirada_em,
          vista: p.vista, pos_x: p.pos_x, pos_y: p.pos_y,
        });
        adicionada = true;
        fechar();
      };
    },
    // Ao fechar (Registrar, Cancelar, ✕ ou botão voltar), a avaria deixa de estar "em preenchimento"
    () => {
      if (!adicionada && p.blob) avisar('Avaria descartada.');
      delete r.avaria_pendente;
      salvar();
      desenhar();
    });
  }

  async function salvarVistoria(btn) {
    const faltam = r.existentes.filter(a => !r.conferidas[a.origem_id]).length;
    if (faltam) { avisar(`Confira as ${faltam} avaria(s) já registrada(s) antes de salvar.`); return; }
    const semFoto = FOTOS.filter(([k]) => !r.fotos[k]);
    if (semFoto.length) { avisar('Faltam fotografias obrigatórias.'); r.etapa = 3; desenhar(); return; }
    btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      r.erro_envio = undefined;
      const res = await enviarVistoria(estado.usuario.id, r);
      await apagarRascunho(estado.usuario.id);
      window.dispatchEvent(new Event('fila-mudou'));
      concluido(res);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Salvar vistoria';
      if (e.status !== 401) avisar(e.message, 6000);
    }
  }

  function concluido(res) {
    render(el, html`<article class="panel concluido">
      <div class="icone-ok">${res.enviada ? '✓' : '⏳'}</div>
      <h2>${res.enviada ? 'Vistoria salva' : 'Vistoria guardada no aparelho'}</h2>
      <p>${res.enviada ? `Placa ${formatarPlaca(r.placa)} registrada com sucesso.` : 'Sem conexão agora. Ela será enviada automaticamente quando a internet voltar — não limpe os dados do navegador.'}</p>
      <div class="acoes-centro">
        ${res.enviada ? html`<a class="secondary botao" href="#/vistoria/${res.id}">Ver vistoria</a>` : ''}
        <button class="primary large" id="outra" type="button">Nova vistoria</button>
      </div></article>`);
    $('#outra').onclick = () => { r = novoRascunho(); desenhar(); };
  }

  async function avancar() {
    if (r.etapa === 1) {
      if (!(await consultarPlaca())) return;
    } else if (r.etapa === 2) {
      const n = Number.parseInt(String(r.hodometro).replace(/\D/g, ''), 10);
      if (!Number.isFinite(n)) { avisar('Informe o hodômetro (km).'); $('#hodometro').focus(); return; }
      r.hodometro = String(n);
      if (r.ultima && n < r.ultima.hodometro && !(await confirmar(
        `O hodômetro informado (${km(n)}) é menor que o da última vistoria (${km(r.ultima.hodometro)}).`,
        { titulo: 'Confira o hodômetro', ok: 'O valor está certo', cancelar: 'Corrigir' }))) return;
      if (r.ultima && n - r.ultima.hodometro > 50000 && !(await confirmar(
        `Diferença de ${km(n - r.ultima.hodometro)} desde a última vistoria.`,
        { titulo: 'Confira o hodômetro', ok: 'O valor está certo', cancelar: 'Corrigir' }))) return;
    } else if (r.etapa === 3) {
      if (FOTOS.some(([k]) => !r.fotos[k])) { avisar('Capture as quatro fotografias obrigatórias.'); return; }
    }
    r.etapa++;
    salvar();
    desenhar();
  }

  let ultimaEtapa = 0;
  function desenhar() {
    const corpo = [etapa1, etapa2, etapa3, etapa4][r.etapa - 1]();
    render(el, html`${cabecalhoTela()}<section class="wizard">${corpo}</section>`);
    if (ultimaEtapa !== r.etapa) { window.scrollTo({ top: 0 }); ultimaEtapa = r.etapa; }

    // Campos de texto: guardam no rascunho a cada alteração
    ['tipo_veiculo', 'marca', 'modelo', 'ano_modelo', 'numero_frota', 'hodometro', 'observacoes'].forEach(id => {
      const c = $(`#${id}`);
      if (c) c.addEventListener('input', () => { r[id] = c.value; salvar(); });
    });
    const placa = $('#placa');
    if (placa) {
      placa.addEventListener('input', () => { placa.value = placa.value.toUpperCase(); });
      placa.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); avancar(); } });
    }
    $('#consultar')?.addEventListener('click', consultarPlaca);
    $('#avancar')?.addEventListener('click', avancar);
    $('[data-voltar]')?.addEventListener('click', () => { r.etapa--; salvar(); desenhar(); });
    $('#descartar')?.addEventListener('click', async () => {
      if (!(await confirmar('As fotos tiradas serão perdidas.', { titulo: 'Descartar esta vistoria?', ok: 'Descartar', perigo: true }))) return;
      await apagarRascunho(estado.usuario.id); r = novoRascunho(); desenhar();
    });
    $$('[data-foto]').forEach(b => b.addEventListener('click', async () => {
      const arq = await tirarFoto();
      if (!arq) return;
      try {
        r.fotos[b.dataset.foto] = { blob: await comprimirFoto(arq), tirada_em: new Date().toISOString() };
        await salvar(); desenhar();
      } catch (e) { avisar(e.message); }
    }));
    $$('[data-conferir]').forEach(b => b.addEventListener('click', () => {
      r.conferidas[b.dataset.conferir] = b.dataset.valor; salvar(); desenhar();
    }));
    $$('[data-remover]').forEach(b => b.addEventListener('click', async () => {
      if (!(await confirmar('A foto e os dados desta avaria serão removidos da vistoria.', { titulo: 'Excluir esta avaria?', ok: 'Excluir', perigo: true }))) return;
      r.avarias.splice(Number(b.dataset.remover), 1); salvar(); desenhar();
    }));
    $('#add-avaria')?.addEventListener('click', () => modalAvaria());
    $('#ler-placa')?.addEventListener('click', e => lerPlacaPorFoto(e.currentTarget));
    $$('[data-vista-tab]').forEach(b => b.addEventListener('click', () => { r.vista_atual = b.dataset.vistaTab; salvar(); desenhar(); }));
    const svg = $('.diagrama-svg.clicavel');
    if (svg) {
      // Partes que já têm avaria nova nesta vista ficam destacadas
      const comAvaria = new Set(r.avarias.filter(a => a.vista === svg.dataset.vista).map(a => a.peca));
      $$('[data-peca]', svg).forEach(el => { if (comAvaria.has(el.dataset.peca)) el.classList.add('com-avaria'); });
      svg.addEventListener('click', e => {
        const alvo = e.target.closest('[data-peca]');
        if (!alvo) { avisar('Toque sobre uma parte do veículo.'); return; }
        const ponto = pontoNoDesenho(svg, e);
        if (!ponto) return;
        alvo.classList.add('realce');
        modalAvaria({ peca: alvo.dataset.peca, vista: svg.dataset.vista, ...{ pos_x: ponto.x, pos_y: ponto.y } });
      });
    }
    $('#salvar')?.addEventListener('click', e => salvarVistoria(e.currentTarget));
  }

  if (r.etapa > 1 && r.placa) avisar('Vistoria em andamento recuperada.');
  desenhar();
  // Página recarregada com uma avaria em preenchimento (ex.: o Android encerrou o app na câmera)
  if (r.etapa === 4 && r.avaria_pendente) modalAvaria();
}
