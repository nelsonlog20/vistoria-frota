// Rascunho e fila de envio guardados no aparelho (IndexedDB, com as fotos em Blob)
// Assim nada se perde se o sinal cair ou a página for recarregada no meio da vistoria.
import { api, ErroApi } from './api.js';

const NOME = 'vistoria-frota', VERSAO = 1;
let dbPromise;
function abrir() {
  dbPromise ||= new Promise((ok, falha) => {
    const req = indexedDB.open(NOME, VERSAO);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('rascunhos')) db.createObjectStore('rascunhos');
      if (!db.objectStoreNames.contains('fila')) db.createObjectStore('fila', { keyPath: 'id_cliente' });
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
  return dbPromise;
}
async function op(store, modo, fn) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const tx = db.transaction(store, modo);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(r?.result);
    tx.onerror = () => falha(tx.error);
  });
}

export const lerRascunho = usuarioId => op('rascunhos', 'readonly', s => s.get(`u${usuarioId}`));
export const salvarRascunho = (usuarioId, r) => op('rascunhos', 'readwrite', s => s.put(r, `u${usuarioId}`));
export const apagarRascunho = usuarioId => op('rascunhos', 'readwrite', s => s.delete(`u${usuarioId}`));

export const listarFila = () => op('fila', 'readonly', s => s.getAll());
const porNaFila = item => op('fila', 'readwrite', s => s.put(item));
const tirarDaFila = id => op('fila', 'readwrite', s => s.delete(id));

// Monta o envio multipart a partir do rascunho
export function montarEnvio(r) {
  const form = new FormData();
  const dados = {
    id_cliente: r.id_cliente, placa: r.placa, unidade: r.unidade, tipo_veiculo: r.tipo_veiculo,
    marca: r.marca, modelo: r.modelo, ano_modelo: r.ano_modelo, numero_frota: r.numero_frota,
    hodometro: r.hodometro, observacoes: r.observacoes, iniciada_em: r.iniciada_em,
    concluida_em: r.concluida_em || new Date().toISOString(), fotos: {}, avarias: [],
  };
  for (const [cat, f] of Object.entries(r.fotos)) {
    if (!f?.blob) continue;
    const campo = `f_${cat}`;
    form.append(campo, f.blob, `${cat}.jpg`);
    dados.fotos[cat] = { campo, tirada_em: f.tirada_em };
  }
  (r.existentes || []).filter(a => r.conferidas?.[a.origem_id] === 'continua').forEach(a => {
    dados.avarias.push({ situacao: 'existente', origem_id: a.origem_id, peca: a.peca, problema: a.problema, observacao: a.observacao });
  });
  r.avarias.forEach((a, i) => {
    const campo = `av_${i}`;
    form.append(campo, a.blob, `avaria_${i}.jpg`);
    dados.avarias.push({
      situacao: 'nova', peca: a.peca, problema: a.problema, observacao: a.observacao, campo, tirada_em: a.tirada_em,
      vista: a.vista || null, pos_x: a.pos_x ?? null, pos_y: a.pos_y ?? null,
    });
  });
  form.append('dados', JSON.stringify(dados));
  return form;
}

// Tenta enviar; se não houver conexão, a vistoria fica na fila do aparelho
export async function enviarVistoria(usuarioId, rascunho) {
  const item = { ...rascunho, usuario_id: usuarioId, concluida_em: rascunho.concluida_em || new Date().toISOString() };
  try {
    const r = await api('/vistorias', { metodo: 'POST', form: montarEnvio(item) });
    return { enviada: true, id: r.id };
  } catch (e) {
    if (e instanceof ErroApi && (e.status === 0 || e.status >= 500)) {
      await porNaFila(item);
      return { enviada: false };
    }
    throw e;
  }
}

let enviando = false;
export async function processarFila(usuarioId) {
  if (enviando) return { enviadas: 0, pendentes: (await listarFila()).length };
  enviando = true;
  let enviadas = 0;
  try {
    for (const item of await listarFila()) {
      if (item.usuario_id !== usuarioId) continue; // só envia com o mesmo usuário que fez a vistoria
      try {
        await api('/vistorias', { metodo: 'POST', form: montarEnvio(item) });
        await tirarDaFila(item.id_cliente);
        enviadas++;
      } catch (e) {
        if (e.status === 0 || e.status >= 500 || e.status === 401 || e.status === 403) break;
        // Erro de validação (400): devolve como rascunho para corrigir, sem perder as fotos
        if (e.status === 400) {
          item.erro_envio = e.message;
          if (!(await lerRascunho(usuarioId))) {
            await salvarRascunho(usuarioId, { ...item, etapa: 4 });
            await tirarDaFila(item.id_cliente);
          } else {
            await porNaFila(item); // já há outro rascunho aberto: continua na fila, com o motivo
          }
        }
      }
    }
  } finally { enviando = false; }
  const pendentes = (await listarFila()).filter(i => i.usuario_id === usuarioId).length;
  return { enviadas, pendentes };
}
