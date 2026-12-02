// Lê a foto de uma folha-resposta: marcadores dos cantos, QR e bolhas. Sem dependências além do decodificador de QR.

const PXMM = 6;               // resolução da leitura das bolhas
const MARCADA = 0.36, LIMPA = 0.22;

export function paraCinza(rgba, largura, altura) {
  const c = new Uint8ClampedArray(largura * altura);
  for (let i = 0, j = 0; i < c.length; i++, j += 4) c[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  return { largura, altura, cinza: c };
}

function reduzir(img, lado) {
  const k = Math.ceil(Math.max(img.largura, img.altura) / lado);
  if (k <= 1) return { ...img, k: 1 };
  const w = Math.floor(img.largura / k), h = Math.floor(img.altura / k), c = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) s += img.cinza[(y * k + b) * img.largura + x * k + a];
    c[y * w + x] = s / (k * k);
  }
  return { largura: w, altura: h, cinza: c, k };
}

// escuro = bem abaixo da média da vizinhança (tolera sombra)
function binarizar({ largura: w, altura: h, cinza }) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < w; x++) { s += cinza[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; }
  }
  const r = Math.round(Math.max(w, h) / 14), bw = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      bw[y * w + x] = cinza[y * w + x] < m * 0.72 ? 1 : 0;
    }
  }
  return bw;
}

function quadrados(bw, w, h) {
  const visto = new Uint8Array(w * h), pilha = new Int32Array(w * h), out = [];
  const minA = w * h * 3e-4, maxA = w * h * 8e-3;
  for (let i = 0; i < bw.length; i++) {
    if (!bw[i] || visto[i]) continue;
    let t = 0, n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    pilha[t++] = i; visto[i] = 1;
    while (t) {
      const p = pilha[--t], x = p % w, y = (p - x) / w;
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x > 0 && bw[p - 1] && !visto[p - 1]) { visto[p - 1] = 1; pilha[t++] = p - 1; }
      if (x < w - 1 && bw[p + 1] && !visto[p + 1]) { visto[p + 1] = 1; pilha[t++] = p + 1; }
      if (y > 0 && bw[p - w] && !visto[p - w]) { visto[p - w] = 1; pilha[t++] = p - w; }
      if (y < h - 1 && bw[p + w] && !visto[p + w]) { visto[p + w] = 1; pilha[t++] = p + w; }
    }
    if (n < minA || n > maxA) continue;
    const cx = sx / n, cy = sy / n, a = sxx / n - cx * cx, b = syy / n - cy * cy, c = sxy / n - cx * cy;
    const d = Math.sqrt(Math.max(0, (a - b) ** 2 / 4 + c * c)), l1 = (a + b) / 2 + d, l2 = (a + b) / 2 - d;
    if (l2 <= 0 || l1 / l2 > 2.4) continue;
    const cheio = n / (12 * Math.sqrt(l1 * l2));        // quadrado cheio = 1; vazado (QR) é bem menor
    if (cheio > 0.88 && cheio < 1.06) out.push({ x: cx, y: cy, n });
  }
  return out.sort((p, q) => q.n - p.n).slice(0, 14);
}

const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

function quatroCantos(cand) {
  let melhor = null;
  for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++)
    for (let c = b + 1; c < cand.length; c++) for (let d = c + 1; d < cand.length; d++) {
      const p = [cand[a], cand[b], cand[c], cand[d]];
      const ns = p.map(q => q.n);
      if (Math.max(...ns) / Math.min(...ns) > 2.6) continue;
      const mx = p.reduce((s, q) => s + q.x, 0) / 4, my = p.reduce((s, q) => s + q.y, 0) / 4;
      p.sort((q, r) => Math.atan2(q.y - my, q.x - mx) - Math.atan2(r.y - my, r.x - mx));
      const l = p.map((q, i) => dist(q, p[(i + 1) % 4]));
      if (Math.min(l[0], l[2]) / Math.max(l[0], l[2]) < 0.6 || Math.min(l[1], l[3]) / Math.max(l[1], l[3]) < 0.6) continue;
      const razao = Math.min(l[0] + l[2], l[1] + l[3]) / Math.max(l[0] + l[2], l[1] + l[3]);
      if (razao < 0.5 || razao > 0.86) continue;                       // a folha é 186 × 273 mm entre marcadores
      let area = 0;
      for (let i = 0; i < 4; i++) area += p[i].x * p[(i + 1) % 4].y - p[(i + 1) % 4].x * p[i].y;
      area = Math.abs(area) / 2;
      const rel = ns.reduce((s, v) => s + v, 0) / 4 / area;            // marcador ÷ folha ≈ 0,00197
      if (rel < 0.0009 || rel > 0.0036) continue;
      if (!melhor || area > melhor.area) melhor = { area, p };
    }
  return melhor && melhor.p;
}

// homografia que leva de mm (4 pontos) para pixels
function homografia(de, para) {
  const M = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = de[i], { x: u, y: v } = para[i];
    M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-9) return null;
    for (let r = 0; r < 8; r++) if (r !== c) {
      const k = M[r][c] / M[c][c];
      for (let j = c; j < 9; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((l, i) => l[8] / l[i]);
}

function amostra(img, H, x, y) {
  const z = H[6] * x + H[7] * y + 1;
  const u = (H[0] * x + H[1] * y + H[2]) / z, v = (H[3] * x + H[4] * y + H[5]) / z;
  const x0 = Math.floor(u), y0 = Math.floor(v);
  if (x0 < 0 || y0 < 0 || x0 >= img.largura - 1 || y0 >= img.altura - 1) return 255;
  const a = u - x0, b = v - y0, i = y0 * img.largura + x0, c = img.cinza;
  return (c[i] * (1 - a) + c[i + 1] * a) * (1 - b) + (c[i + img.largura] * (1 - a) + c[i + img.largura + 1] * a) * b;
}

function lerQR(img, H, centro, jsQR) {
  for (const px of [8, 12, 5]) {                           // pixels por mm: tenta nitidez diferente
    const n = 44 * px, d = new Uint8ClampedArray(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = amostra(img, H, centro[0] - 22 + i / px, centro[1] - 22 + j / px), k = (j * n + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
    }
    const q = jsQR(d, n, n, { inversionAttempts: 'dontInvert' });
    if (q) return q;
  }
  return null;
}

function escuro(img, H, o, r) {
  let s = 0, n = 0;
  const ri = r * 0.72;
  for (let y = -ri; y <= ri; y += 1 / PXMM) for (let x = -ri; x <= ri; x += 1 / PXMM)
    if (x * x + y * y <= ri * ri) { s += amostra(img, H, o.x + x, o.y + y); n++; }
  const anel = [];
  for (let k = 0; k < 24; k++) anel.push(amostra(img, H, o.x + r * 1.27 * Math.cos(k * Math.PI / 12), o.y + r * 1.27 * Math.sin(k * Math.PI / 12)));
  anel.sort((a, b) => b - a);
  const branco = anel.slice(0, 10).reduce((a, b) => a + b, 0) / 10;
  return 1 - s / n / Math.max(branco, 1);
}

function decidir(item, niveis) {
  const ord = niveis.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
  const [m1, i1] = ord[0], m2 = ord[1] ? ord[1][0] : 0;
  const marca = item.opcoes[i1].r;
  if (m1 < LIMPA) return { marca: null, status: 'branco' };
  if (m1 < MARCADA) return { marca, status: 'duvida' };
  if (m2 >= MARCADA) return m1 - m2 > 0.3 ? { marca, status: 'duvida' } : { marca: null, status: 'dupla' };
  if (m2 >= LIMPA && m1 - m2 < 0.25) return { marca, status: 'duvida' };
  return { marca, status: 'ok' };
}

export function lerFolha(img, pacote, jsQR) {
  const falha = motivo => ({ ok: false, motivo });
  const f = pacote.folha, p = reduzir(img, 1600);
  const cantos = quatroCantos(quadrados(binarizar(p), p.largura, p.altura));
  if (!cantos) return falha('Não achei os 4 quadrados dos cantos. Fotografe a folha inteira, sem dedo nem sombra forte nos cantos.');
  const px = cantos.map(q => ({ x: (q.x + 0.5) * p.k - 0.5, y: (q.y + 0.5) * p.k - 0.5 }));
  const [tl, tr, bl, br] = f.marcadores, mm = [tl, tr, br, bl];
  for (let g = 0; g < 4; g++) {
    const H = homografia(mm, [0, 1, 2, 3].map(i => px[(i + g) % 4]));
    const qr = H && lerQR(img, H, f.qr_centro, jsQR);
    if (!qr) continue;
    const L = qr.location, n = Math.hypot(L.topRightCorner.x - L.topLeftCorner.x, L.topRightCorner.y - L.topLeftCorner.y);
    if (L.topRightCorner.x - L.topLeftCorner.x < n * 0.8) continue;        // QR deitado: rotação errada
    const s = qr.data.split('|');
    if (s.length !== 5 || s[0] !== (pacote.qr_prefixo || 'PAI1')) return falha('O código da folha não é de uma prova deste sistema.');
    const id = { prova: s[1], turma: s[2], n: Number(s[3]), versao: s[4] };
    if (id.n >= (pacote.avulso_a_partir ?? Infinity)) id.n = 0;            // folha avulsa: o app pergunta o número
    if (id.prova !== pacote.prova) return falha(`Esta folha é da prova ${id.prova}; a prova aberta é ${pacote.prova}.`);
    if (!pacote.versoes.includes(id.versao) || !pacote.turmas.includes(id.turma)) return falha('Turma ou versão desconhecida.');
    const respostas = {};
    for (const it of f.itens) respostas[it.n] = decidir(it, it.opcoes.map(o => escuro(img, H, o, f.raio)));
    return { ok: true, qr: id, respostas };
  }
  return falha('Não consegui ler o código QR. Aproxime, foque e evite reflexo.');
}
