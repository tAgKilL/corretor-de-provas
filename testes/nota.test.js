import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { corrigir, csv, relatorio, validarPacote, pendencias } from '../js/nota.js';

const pacote = JSON.parse(readFileSync(new URL('./folhas/pacote.json', import.meta.url)));
const g = v => ({ ...Object.fromEntries(Object.entries(pacote.gabarito[v]).map(([q, m]) => [q, { marca: m, status: 'ok' }])),
  11: { marca: '1', status: 'ok' }, 12: { marca: '½', status: 'ok' }, 13: { marca: '0', status: 'ok' }, 14: { marca: '1', status: 'ok' }, 15: { marca: '1', status: 'ok' } });
const folha = (n, v = 'A', mud = {}) => ({ turma: '9A', n, versao: v, respostas: { ...g(v), ...mud } });

test('nota soma objetivas e níveis do professor', () => assert.equal(corrigir(pacote, folha(1)).total, 5 + 3.5));
test('versão B usa o próprio gabarito', () => assert.equal(corrigir(pacote, folha(1, 'B')).total, 8.5));
test('dupla e branco valem zero', () => {
  assert.equal(corrigir(pacote, folha(1, 'A', { 1: { marca: null, status: 'dupla' }, 2: { marca: null, status: 'branco' } })).total, 7.5);
});
test('questão anulada dá ponto a todos', () => {
  assert.equal(corrigir({ ...pacote, anuladas: ['1'] }, folha(1, 'A', { 1: { marca: null, status: 'branco' } })).total, 8.5);
});
test('discursiva sem marca é pendência', () => {
  assert.deepEqual(pendencias(pacote, folha(1, 'A', { 12: { marca: null, status: 'branco' }, 3: { marca: 'B', status: 'duvida' } })), ['3', '12']);
});
test('CSV em padrão brasileiro e sem fórmula', () => {
  const t = csv({ ...pacote, alunos: [{ turma: '9A', n: 1, nome: '=HYPERLINK("x");Zé' }] }, [folha(1)]);
  assert.match(t, /^﻿/);
  assert.match(t, /8,5/);
  assert.ok(t.includes(`"'=HYPERLINK(""x"");Zé"`));
});
test('relatório só tem agregados e aceita turma com 8 ou mais', () => {
  const fs = [...Array(9)].map((_, i) => folha(i + 1, i % 2 ? 'B' : 'A', i < 3 ? { 1: { marca: pacote.gabarito[i % 2 ? 'B' : 'A'][1] === 'E' ? 'D' : 'E', status: 'ok' } } : {}));
  const r = relatorio(pacote, fs);
  assert.deepEqual(Object.keys(r.turmas['9A']).sort(), ['n', 'questoes']);
  assert.equal(r.turmas['9A'].n, 9);
  assert.equal(r.turmas['9A'].questoes[2].acertos, 9);
  assert.equal(r.turmas['9A'].questoes[12].media, 0.5);
  assert.ok(!JSON.stringify(r).includes('Fict'));
});
test('contagem volta para a ordem original das alternativas', () => {
  const r = relatorio(pacote, [...Array(8)].map((_, i) => folha(i + 1, 'B')));
  assert.deepEqual(r.turmas['9A'].questoes[1].contagem, [0, 0, 8, 0, 0]);   // correta original da Q1 = índice 2
});
test('turma pequena fica fora do relatório', () => assert.deepEqual(relatorio(pacote, [folha(1)]).turmas, {}));
test('pacote inválido', () => {
  assert.throws(() => validarPacote({}), /pacote/i);
  assert.throws(() => validarPacote({ ...pacote, formato: 2 }), /formato/i);
  assert.equal(validarPacote(pacote), pacote);
});
test('CSV leva o destino na planilha', () => {
  const p = { ...pacote, destino: { escola: 'exemplo', componente: 'Física', coluna: 'VA' } };
  const l = csv(p, [folha(1)]).slice(1).split('\r\n').map(x => x.split(';'));
  assert.deepEqual(l[0].slice(-4), ['Prova', 'Escola', 'Componente', 'Coluna']);
  assert.deepEqual(l[1].slice(-4), ['DEMO-01', 'exemplo', 'Física', 'VA']);
});
