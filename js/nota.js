// Regras de nota, planilha e relatório agregado.

const MIN_TURMA = 8;
const arred = x => Math.round(x * 1e4) / 1e4;
const nivel = r => ({ '¼': 0.25, '½': 0.5, '¾': 0.75 })[r] ?? Number(r);
export const fmt = x => String(arred(x)).replace('.', ',');

export function validarPacote(p) {
  if (!p || typeof p !== 'object' || !p.prova || !p.folha || !Array.isArray(p.folha.itens)) throw new Error('Este arquivo não é um pacote de prova.');
  if (p.formato !== 1) throw new Error('Formato de pacote mais novo que o aplicativo. Atualize o aplicativo.');
  for (const k of ['gabarito', 'ordem', 'valores', 'turmas', 'versoes', 'niveis']) if (!p[k]) throw new Error(`Pacote incompleto: falta ${k}.`);
  return p;
}

// nota de um item; null = ainda sem marca do professor
function pontos(pacote, folha, item) {
  const r = folha.respostas[item.n] || { marca: null, status: 'branco' }, v = pacote.valores[item.n];
  if ((pacote.anuladas || []).includes(String(item.n))) return v;
  if (item.tipo === 'objetiva') return r.marca && r.marca === pacote.gabarito[folha.versao][item.n] ? v : 0;
  return r.marca == null ? null : v * nivel(r.marca);
}

export function corrigir(pacote, folha) {
  const itens = {};
  let objetivas = 0, professor = 0;
  for (const it of pacote.folha.itens) {
    const p = pontos(pacote, folha, it);
    itens[it.n] = p;
    if (it.tipo === 'objetiva') objetivas += p; else professor += p || 0;
  }
  return { itens, objetivas: arred(objetivas), professor: arred(professor), total: arred(objetivas + professor) };
}

export function pendencias(pacote, folha) {
  return pacote.folha.itens.filter(it => {
    const r = folha.respostas[it.n];
    return !r || r.status === 'duvida' || (it.tipo === 'professor' && r.marca == null);
  }).map(it => String(it.n));
}

export function nomeDe(pacote, folha) {
  return (pacote.alunos || []).find(a => a.turma === folha.turma && a.n === folha.n)?.nome || '';
}

function celula(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;                 // planilha não executa nome como fórmula
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csv(pacote, folhas) {
  const its = pacote.folha.itens;
  const lin = [['Turma', 'Nº', 'Nome', 'Versão', ...its.map(i => `Q${i.n}`), 'Objetivas', 'Professor', 'Total', 'Pendências', 'Prova', 'Escola', 'Componente', 'Coluna']];
  const d = pacote.destino || {};
  for (const f of ordenar(folhas)) {
    const c = corrigir(pacote, f);
    lin.push([f.turma, f.n, nomeDe(pacote, f), f.versao, ...its.map(i => c.itens[i.n] == null ? '' : fmt(c.itens[i.n])),
      fmt(c.objetivas), fmt(c.professor), fmt(c.total), pendencias(pacote, f).join(' '), pacote.prova, d.escola || '', d.componente || '', d.coluna || '']);
  }
  return '﻿' + lin.map(l => l.map(celula).join(';')).join('\r\n');
}

export const ordenar = fs => [...fs].sort((a, b) => a.turma.localeCompare(b.turma) || a.n - b.n);

// só médias e contagens por turma: nada que identifique aluno
export function relatorio(pacote, folhas) {
  const turmas = {};
  for (const t of pacote.turmas) {
    const fs = folhas.filter(f => f.turma === t);
    if (fs.length < MIN_TURMA) continue;
    const questoes = {};
    for (const it of pacote.folha.itens) {
      const v = pacote.valores[it.n], ps = fs.map(f => pontos(pacote, f, it)).filter(p => p != null);
      const q = { media: ps.length ? arred(ps.reduce((a, b) => a + b, 0) / ps.length / v) : null,
        em_branco: fs.filter(f => f.respostas[it.n]?.marca == null).length };
      if (it.tipo === 'objetiva') {
        q.contagem = it.opcoes.map(() => 0);
        for (const f of fs) {
          const m = f.respostas[it.n]?.marca;
          if (m) q.contagem[pacote.ordem[f.versao][it.n]['ABCDEFGH'.indexOf(m)]]++;
        }
        q.acertos = fs.filter(f => f.respostas[it.n]?.marca === pacote.gabarito[f.versao][it.n]).length;
        if (it.n in (pacote.iscas || {})) q.isca = q.contagem[pacote.iscas[it.n]];
      }
      questoes[it.n] = q;
    }
    turmas[t] = { n: fs.length, questoes };
  }
  return { formato: 1, prova: pacote.prova, data: new Date().toISOString().slice(0, 10), turmas };
}
