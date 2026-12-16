import PDFDocument from 'pdfkit';
import { caminhoSeguro, dataHora } from './util.js';

const NOMES_FOTO = { placa: 'Placa', hodometro: 'Hodômetro', frente: 'Frente em 45°', traseira: 'Traseira em 45°' };
const VISTAS = {
  'cavalo-esquerdo': 'Cavalo mecânico — lado esquerdo', 'cavalo-direito': 'Cavalo mecânico — lado direito',
  'cavalo-frente': 'Cavalo mecânico — frente', 'cavalo-traseira': 'Cavalo mecânico — traseira',
  'carreta-esquerdo': 'Carreta — lado esquerdo', 'carreta-direito': 'Carreta — lado direito',
  'carreta-frente': 'Carreta — frente', 'carreta-traseira': 'Carreta — traseira',
};
const AZUL = '#10263d';
const CINZA = '#68798a';

export function gerarPdf(v, saida) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Vistoria ${v.placa}` } });
  doc.pipe(saida);
  const largura = doc.page.width - 80;

  doc.rect(0, 0, doc.page.width, 70).fill(AZUL);
  doc.fillColor('#ffffff').fontSize(18).font('Helvetica-Bold').text('Relatório de vistoria veicular', 40, 24);
  doc.fontSize(9).font('Helvetica').text(`Emitido em ${dataHora(new Date())}`, 40, 48);
  doc.fillColor('#000000').moveDown(3);
  doc.y = 90;

  const linha = (rotulo, valor) => {
    doc.font('Helvetica-Bold').fontSize(10).fillColor(CINZA).text(`${rotulo}: `, { continued: true });
    doc.font('Helvetica').fillColor('#000000').text(valor || '—');
  };
  linha('Placa', v.placa);
  linha('Veículo', [v.marca, v.modelo, v.ano_modelo].filter(Boolean).join(' '));
  linha('Tipo', v.tipo_veiculo);
  linha('Número da frota', v.numero_frota);
  linha('Unidade', v.unidade);
  linha('Hodômetro', `${Number(v.hodometro).toLocaleString('pt-BR')} km`);
  linha('Vistoriador', `${v.vistoriador} (${v.vistoriador_login})`);
  linha('Concluída em', dataHora(v.concluida_em));
  if (v.observacoes) linha('Observações', v.observacoes);

  const titulo = t => {
    if (doc.y > doc.page.height - 120) doc.addPage();
    doc.moveDown(1).font('Helvetica-Bold').fontSize(13).fillColor(AZUL).text(t).fillColor('#000000').moveDown(0.4);
  };
  const imagem = (caminho, w, h) => {
    if (doc.y + h > doc.page.height - 50) doc.addPage();
    const y = doc.y;
    try { doc.image(caminhoSeguro(caminho), doc.x, y, { fit: [w, h], align: 'left' }); }
    catch { doc.fontSize(9).fillColor(CINZA).text('(imagem indisponível)', doc.x, y).fillColor('#000000'); }
    doc.y = y + h + 8;
  };

  titulo('Fotografias obrigatórias');
  const colW = (largura - 12) / 2;
  const imgH = 150;
  for (let i = 0; i < v.fotos.length; i += 2) {
    if (doc.y + imgH + 20 > doc.page.height - 50) doc.addPage();
    const y = doc.y;
    v.fotos.slice(i, i + 2).forEach((f, j) => {
      const x = 40 + j * (colW + 12);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(CINZA).text(NOMES_FOTO[f.categoria] || f.categoria, x, y, { width: colW });
      try { doc.image(caminhoSeguro(f.caminho), x, y + 13, { fit: [colW, imgH] }); }
      catch { doc.font('Helvetica').text('(imagem indisponível)', x, y + 20); }
    });
    doc.fillColor('#000000');
    doc.x = 40;
    doc.y = y + imgH + 24;
  }

  titulo(`Avarias (${v.avarias.length})`);
  if (!v.avarias.length) doc.font('Helvetica').fontSize(10).text('Nenhuma avaria registrada.');
  for (const a of v.avarias) {
    if (doc.y > doc.page.height - 200) doc.addPage();
    const etiqueta = a.situacao === 'nova' ? 'NOVA' : 'JÁ EXISTENTE';
    doc.font('Helvetica-Bold').fontSize(10).fillColor(a.situacao === 'nova' ? '#a53b35' : CINZA).text(`[${etiqueta}] `, { continued: true });
    doc.fillColor('#000000').text(`${a.peca} — ${a.problema}`);
    doc.font('Helvetica').fontSize(9);
    if (a.situacao === 'existente' && a.registrada_em) {
      doc.fillColor(CINZA).text(`Registrada pela primeira vez em ${dataHora(a.registrada_em)} por ${a.registrada_por}`).fillColor('#000000');
    }
    if (a.vista && VISTAS[a.vista]) doc.fillColor(CINZA).text(`Marcada no desenho: ${VISTAS[a.vista]}`).fillColor('#000000');
    if (a.observacao) doc.text(`Observações: ${a.observacao}`, { width: largura });
    if (a.foto_caminho) imagem(a.foto_caminho, 220, 140);
    doc.moveDown(0.5);
  }

  doc.end();
}
