import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { lerFolha } from '../js/visao.js';

const jsQR = createRequire(import.meta.url)('../vendor/jsQR.js');
const dir = new URL('./folhas/', import.meta.url);
export const pacote = JSON.parse(readFileSync(new URL('pacote.json', dir)));
function img(nome) {
  const b = gunzipSync(readFileSync(new URL(nome + '.pgm.gz', dir)));
  const fim = b.indexOf(10);
  const [, w, h] = b.subarray(0, fim).toString().split(' ').map(Number);
  return { largura: w, altura: h, cinza: new Uint8ClampedArray(b.subarray(fim + 1)) };
}
const ler = n => lerFolha(img(n), pacote, jsQR);
const certo = Object.fromEntries([...Array(10)].map((_, i) => [i + 1, 'ABCDE'[((i + 1) * 2) % 5]]));
const prof = { 11: '1', 12: '½', 13: '0', 14: '1', 15: '1' };

for (const n of ['limpa', 'torta', 'girada90', 'girada180', 'escura', 'azul_clara', 'mesa_clara', 'pequena']) {
  test(`lê foto ${n}`, () => {
    const r = ler(n);
    assert.equal(r.ok, true, r.motivo);
    assert.deepEqual(r.qr, { prova: 'DEMO-01', turma: '9A', n: 3, versao: 'A' });
    for (const [q, v] of Object.entries({ ...certo, ...prof })) {
      assert.equal(r.respostas[q].marca, v, `Q${q} ${JSON.stringify(r.respostas[q])}`);
      assert.equal(r.respostas[q].status, 'ok', `Q${q}`);
    }
  });
}
test('branco e dupla pedem conferência', () => {
  const r = ler('problemas').respostas;
  assert.equal(r[1].status, 'branco');
  assert.equal(r[2].status, 'dupla');
  assert.equal(r[3].marca, 'A');
});
test('canto coberto é recusado', () => assert.match(ler('canto_coberto').motivo, /canto|marcador/i));
test('imagem que não é folha é recusada', () => assert.equal(ler('nao_e_folha').ok, false));
test('folha de outra prova é recusada', () => assert.match(ler('outra_prova').motivo, /OUTRA-9/));
test('folha sem número volta com n = 0', () => assert.equal(ler('sem_numero').qr.n, 0));
test('versão B', () => {
  const r = ler('versao_b');
  assert.equal(r.qr.versao, 'B');
  for (let q = 1; q <= 10; q++) assert.equal(r.respostas[q].marca, pacote.gabarito.B[q]);
});

const outro = JSON.parse(readFileSync(new URL('pacote_outra_geometria.json', dir)));
test('lê folha de outra geometria e prefixo de QR', () => {
  const r = lerFolha(img('geometria'), outro, jsQR);
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(r.qr, { prova: 'F0', turma: 'EMX', n: 3, versao: 'A' });
  for (let q = 1; q <= 10; q++) assert.deepEqual(r.respostas[q], { marca: outro.gabarito.A[q], status: 'ok' });
  for (let q = 11; q <= 18; q++) assert.deepEqual(r.respostas[q], { marca: '1', status: 'ok' });
});
test('folha avulsa pede o número', () => assert.equal(lerFolha(img('geometria_avulsa'), outro, jsQR).qr.n, 0));
test('folha de outro prefixo é recusada', () => assert.match(lerFolha(img('geometria'), pacote, jsQR).motivo, /código da folha/));
