import { lerFolha, paraCinza } from './visao.js';
import { validarPacote, corrigir, pendencias, nomeDe, csv, relatorio, ordenar, fmt } from './nota.js';

const $ = s => document.querySelector(s);
const CH = 'corretor:';
const ler = k => JSON.parse(localStorage.getItem(CH + k) || 'null');
const gravar = (k, v) => localStorage.setItem(CH + k, JSON.stringify(v));
const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };

let atual = null;                                   // { pacote, folhas }
const provas = () => ler('provas') || [];

function abrir(id) { atual = ler('p:' + id); gravar('atual', id); desenhar(); }
function salvar() {
  try { gravar('p:' + atual.pacote.prova, atual); }
  catch { alert('O aparelho ficou sem espaço e esta leitura não foi salva. Exporte uma cópia de segurança e apague provas antigas.'); }
  desenhar();
}
function adicionar(dados) {
  const id = dados.pacote.prova;
  if (!provas().includes(id)) gravar('provas', [...provas(), id]);
  gravar('p:' + id, dados);
  abrir(id);
  navigator.storage?.persist?.();
}

async function arquivoJson(input, fn) {
  const a = input.files[0];
  input.value = '';
  if (!a) return;
  try { fn(JSON.parse(await a.text())); }
  catch (e) { alert(e instanceof SyntaxError ? 'O arquivo não é um JSON válido.' : e.message); }
}
$('#abrir-pacote').onchange = e => arquivoJson(e.target, p => {
  validarPacote(p);
  const ja = ler('p:' + p.prova);
  if (ja?.folhas.length && !confirm(`A prova ${p.prova} já tem ${ja.folhas.length} folhas. Atualizar o gabarito e manter as leituras?`)) return;
  adicionar({ pacote: { ...p, anuladas: ja?.pacote.anuladas || [] }, folhas: ja?.folhas || [] });
});
$('#abrir-copia').onchange = e => arquivoJson(e.target, c => {
  if (c.copia !== 1 || !Array.isArray(c.folhas)) throw new Error('Este arquivo não é uma cópia de segurança do corretor.');
  validarPacote(c.pacote);
  const ja = ler('p:' + c.pacote.prova);
  if (ja?.folhas.length && !confirm(`Substituir as ${ja.folhas.length} leituras de ${c.pacote.prova} pelas ${c.folhas.length} da cópia?`)) return;
  adicionar({ pacote: c.pacote, folhas: c.folhas });
});

async function imagem(arquivo) {
  const b = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const k = Math.min(1, 3200 / Math.max(b.width, b.height));
  const c = el('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) });
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return paraCinza(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}

async function processar(input) {
  const fotos = [...input.files];
  input.value = '';
  if (!fotos.length) return;
  if (!atual) return alert('Abra primeiro o pacote da prova.');
  let boas = 0;
  for (const [i, f] of fotos.entries()) {
    $('#andamento').textContent = `Lendo ${i + 1} de ${fotos.length}…`;
    await new Promise(r => setTimeout(r));
    let r;
    try { r = lerFolha(await imagem(f), atual.pacote, window.jsQR); }
    catch { r = { ok: false, motivo: 'Não consegui abrir esta imagem. No iPhone, use fotos em JPEG.' }; }
    if (!r.ok) { $('#leituras').prepend(el('div', { className: 'cartao falha' }, el('h3', { textContent: f.name || 'Foto' }), el('p', { textContent: r.motivo }))); continue; }
    const nova = { turma: r.qr.turma, n: r.qr.n, versao: r.qr.versao, respostas: r.respostas };
    if (!nova.n) { if (!(await pedirNumero(nova))) continue; }
    if (await guardar(nova)) boas++;
  }
  $('#andamento').textContent = `${boas} de ${fotos.length} lidas. Total: ${atual.folhas.length} folhas.`;
}
$('#camera').onchange = e => processar(e.target);
$('#fotos').onchange = e => processar(e.target);

async function guardar(nova) {
  const i = atual.folhas.findIndex(f => f.turma === nova.turma && f.n === nova.n);
  const igual = i >= 0 && JSON.stringify(atual.folhas[i].respostas) === JSON.stringify(nova.respostas);
  if (i >= 0 && !igual && !confirm(`${rotulo(nova)} já foi lida. Substituir pela nova foto?`)) return false;
  if (i >= 0) atual.folhas[i] = nova; else atual.folhas.push(nova);
  salvar();
  mostrar(nova);
  return true;
}
const rotulo = f => `${f.turma} nº ${f.n}${nomeDe(atual.pacote, f) ? ' · ' + nomeDe(atual.pacote, f) : ''}`;

function mostrar(f) {
  const id = `l-${f.turma}-${f.n}`, pend = pendencias(atual.pacote, f), c = corrigir(atual.pacote, f);
  document.getElementById(id)?.remove();
  const b = el('button', { textContent: pend.length ? 'Conferir' : 'Ver respostas' });
  b.onclick = () => conferir(f);
  $('#leituras').prepend(el('div', { id, className: 'cartao ' + (pend.length ? 'duvida' : 'ok') }, el('h3', { textContent: rotulo(f) }),
    el('p', { textContent: `Nota ${fmt(c.total)} (objetivas ${fmt(c.objetivas)} + professor ${fmt(c.professor)}) · versão ${f.versao}` }),
    ...(pend.length ? [el('p', { textContent: `Conferir: questões ${pend.join(', ')}` })] : []), b));
}

function dialogo(titulo, ...corpo) {
  $('#dlg-titulo').textContent = titulo;
  $('#dlg-corpo').replaceChildren(...corpo);
  const d = $('#dialogo');
  d.returnValue = '';
  d.showModal();
  return new Promise(r => { d.onclose = () => r(d.returnValue === 'sim'); });
}

async function pedirNumero(f) {
  const campo = el('input', { type: 'number', min: 1, max: 99, required: false, inputMode: 'numeric' });
  if (!(await dialogo(`Folha sem número (${f.turma}, versão ${f.versao})`, el('label', {}, 'Número de chamada escrito na folha ', campo)))) return false;
  f.n = Number(campo.value);
  return Number.isInteger(f.n) && f.n > 0 ? true : (alert('Número inválido; a folha não foi salva.'), false);
}

async function conferir(f) {
  const campos = new Map();
  const corpo = el('div', { className: 'campos' });
  const pend = pendencias(atual.pacote, f);
  for (const it of atual.pacote.folha.itens) {
    const r = f.respostas[it.n] || {}, s = el('select');
    s.append(new Option('em branco', ''), ...it.opcoes.map(o => new Option(o.r, o.r)));
    if (it.tipo === 'objetiva') s.append(new Option('dupla (zero)', 'DUPLA'));
    s.value = r.status === 'dupla' ? 'DUPLA' : r.marca || '';
    campos.set(it.n, s);
    corpo.append(el('label', {}, `Q${it.n}${pend.includes(String(it.n)) ? ' ⚠ conferir' : ''}`, s));
  }
  if (!(await dialogo(rotulo(f), corpo))) return;
  for (const [n, s] of campos) f.respostas[n] = s.value === 'DUPLA' ? { marca: null, status: 'dupla' } : s.value ? { marca: s.value, status: 'ok' } : { marca: null, status: 'branco' };
  salvar();
  mostrar(f);
}

async function baixar(nome, texto, tipo) {
  const arq = new File([texto], nome, { type: tipo });
  const celular = matchMedia('(pointer: coarse)').matches;
  if (celular && navigator.canShare?.({ files: [arq] })) {
    try { await navigator.share({ files: [arq] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(arq), download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const exige = () => atual || (alert('Abra primeiro o pacote da prova.'), null);
$('#exp-csv').onclick = () => {
  if (!exige()) return;
  const p = atual.folhas.filter(f => pendencias(atual.pacote, f).length).length;
  if (p && !confirm(`${p} folha(s) ainda têm questões a conferir. Exportar assim mesmo?`)) return;
  baixar(`notas-${atual.pacote.prova}.csv`, csv(atual.pacote, atual.folhas), 'text/csv');
};
$('#exp-rel').onclick = () => {
  if (!exige()) return;
  const r = relatorio(atual.pacote, atual.folhas);
  if (!Object.keys(r.turmas).length) return alert('Nenhuma turma com 8 folhas ou mais. O relatório só leva médias de turma, sem nomes.');
  baixar(`relatorio-${atual.pacote.prova}.json`, JSON.stringify(r, null, 1), 'application/json');
};
$('#exp-copia').onclick = () => exige() && baixar(`copia-${atual.pacote.prova}.json`, JSON.stringify({ copia: 1, ...atual }), 'application/json');
$('#apagar').onclick = () => {
  if (!exige() || !confirm(`Apagar ${atual.pacote.prova} e ${atual.folhas.length} leituras deste aparelho? Não dá para desfazer.`)) return;
  const id = atual.pacote.prova;
  localStorage.removeItem(CH + 'p:' + id);
  gravar('provas', provas().filter(p => p !== id));
  atual = null;
  gravar('atual', null);
  $('#leituras').replaceChildren();
  desenhar();
};

function desenhar() {
  const pk = atual?.pacote;
  $('#prova-atual').textContent = pk ? `${pk.titulo} (${pk.prova}) · ${atual.folhas.length} folhas` : 'Nenhuma prova aberta';
  $('#lista-provas').replaceChildren(...provas().map(id => {
    const b = el('button', { textContent: id === pk?.prova ? `${id} (aberta)` : id });
    b.onclick = () => { $('#leituras').replaceChildren(); abrir(id); };
    return b;
  }));
  $('#anular').replaceChildren(...(pk ? pk.folha.itens.map(it => {
    const c = el('input', { type: 'checkbox', checked: (pk.anuladas || []).includes(String(it.n)) });
    c.onchange = () => { const s = new Set(pk.anuladas || []); c.checked ? s.add(String(it.n)) : s.delete(String(it.n)); pk.anuladas = [...s]; salvar(); };
    return el('label', { className: 'botao' }, c, ` Q${it.n}`);
  }) : []));
  if (!pk || !atual.folhas.length) return $('#tabela').replaceChildren(el('p', { textContent: 'Nenhuma folha lida ainda.' }));
  const corpo = el('tbody');
  for (const f of ordenar(atual.folhas)) {
    const c = corrigir(pk, f), pend = pendencias(pk, f), b = el('button', { textContent: pend.length ? `Conferir ${pend.join(', ')}` : 'Ver' });
    b.onclick = () => conferir(f);
    corpo.append(el('tr', {}, el('td', { textContent: f.turma }), el('td', { textContent: f.n }), el('td', { textContent: nomeDe(pk, f) }),
      el('td', { className: 'num', textContent: fmt(c.objetivas) }), el('td', { className: 'num', textContent: fmt(c.professor) }),
      el('td', { className: 'num', textContent: fmt(c.total) }), el('td', {}, b)));
  }
  const cab = el('tr', {}, ...['Turma', 'Nº', 'Nome', 'Objetivas', 'Professor', 'Total', ''].map(t => el('th', { textContent: t, scope: 'col' })));
  const faltam = (pk.alunos || []).filter(a => !atual.folhas.some(f => f.turma === a.turma && f.n === a.n));
  $('#tabela').replaceChildren(el('table', {}, el('thead', {}, cab), corpo),
    ...(faltam.length ? [el('p', { className: 'nota', textContent: `Sem folha: ${faltam.map(a => `${a.turma} nº ${a.n}`).join(', ')}` })] : []));
}

for (const b of document.querySelectorAll('nav button')) b.onclick = () => {
  for (const o of document.querySelectorAll('nav button')) o.setAttribute('aria-current', o === b);
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'tela-' + b.dataset.tela;
};
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  $('#instalar').hidden = false;
  $('#instalar').onclick = () => e.prompt();
});
// label com input escondido: funciona também pelo teclado
for (const l of document.querySelectorAll('label.botao:has(input[type=file])')) {
  l.tabIndex = 0;
  l.setAttribute('role', 'button');
  l.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); l.querySelector('input').click(); } };
}
const id = ler('atual');
if (id) atual = ler('p:' + id);
desenhar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
