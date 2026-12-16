// Copia o leitor de placas (Tesseract) para web/public/ocr antes do build do frontend.
// Os arquivos são servidos pelo próprio sistema: o leitor funciona sem internet externa
// e sem depender de CDN (a política de segurança da página só permite a própria origem).
import fs from 'node:fs';
import path from 'node:path';

const destino = path.resolve('web/public/ocr');
fs.mkdirSync(destino, { recursive: true });
const arquivos = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];
for (const [origem, nome] of arquivos) fs.copyFileSync(path.resolve(origem), path.join(destino, nome));
console.log(`Leitor de placas copiado para ${destino}`);
