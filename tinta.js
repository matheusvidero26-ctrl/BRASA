// Tinta: rasteriza num canvas 2D o que a mesa desenha como plano: um elemento de texto do DOM, com a fonte real.
// O texto continua no DOM (transparente); aqui cada letra é desenhada na posição que o navegador deu a ela (assim o
// espaçamento, o kerning e a caixa alta do CSS valem sem refazer conta nenhuma). Se o elemento tem um transform no
// CSS, o giro vai junto no desenho, e o plano sai reto e nítido.

// larguras de fonte que o canvas 2D entende por nome
const LARGURAS = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded']];
const nomeDaLargura = (v) => {
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 'normal';
  return LARGURAS.reduce((a, b) => (Math.abs(b[0] - n) < Math.abs(a[0] - n) ? b : a))[1];
};

const regua = document.createElement('canvas').getContext('2d');
const subidas = new Map();
// a distância do alto da caixa da letra até a linha de base, para uma fonte
function subida(fonte, estica) {
  const chave = `${fonte}|${estica}`;
  if (!subidas.has(chave)) {
    regua.font = fonte;
    if ('fontStretch' in regua) regua.fontStretch = estica;
    subidas.set(chave, regua.measureText('Hg').fontBoundingBoxAscent);
  }
  return subidas.get(chave);
}
export const esquecerFontes = () => { subidas.clear(); esticaReal.clear(); };

// O canvas do Safari (e do Firefox) ignora a largura da fonte: desenha o eixo wdth sempre no normal. Aí cada letra sai
// mais estreita que o lugar que o DOM deu a ela e a palavra fica com buracos ("B lip"). Mede uma vez por fonte se o
// canvas obedece; se não, cada letra é esticada na horizontal até a largura que ela tem no DOM.
const esticaReal = new Map();
function canvasEstica(fonte, estica) {
  if (estica === 'normal') return true;
  const chave = `${fonte}|${estica}`;
  if (!esticaReal.has(chave)) {
    const normal = fonte.replace(` ${estica} `, ' normal ');
    regua.font = normal;
    if ('fontStretch' in regua) regua.fontStretch = 'normal';
    const a = regua.measureText('BHmo').width;
    regua.font = fonte;
    if ('fontStretch' in regua) regua.fontStretch = estica;
    esticaReal.set(chave, Math.abs(regua.measureText('BHmo').width - a) > 0.5);
  }
  return esticaReal.get(chave);
}

/**
 * Mede e desenha o texto de `el`. `escala` = pontos do canvas por px de CSS (o devicePixelRatio da mesa).
 * Devolve o canvas e a caixa dele na página (px), mais o que a animação precisa: o meio do texto, a direção e o
 * comprimento da escrita e a altura da linha.
 */
export function rasterizar(el, escala, tetoTextura = 4096) {
  const estilo = getComputedStyle(el);
  const matriz = estilo.transform && estilo.transform !== 'none' ? new DOMMatrix(estilo.transform) : null;
  // mede sem o giro (medir e devolver na mesma tarefa: nada pisca)
  const guardado = [el.style.getPropertyValue('transform'), el.style.getPropertyPriority('transform')];
  if (matriz) el.style.setProperty('transform', 'none', 'important');
  const caixaEl = el.getBoundingClientRect();
  const letras = [];
  const anda = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const faixa = document.createRange();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, corpoMax = 0;
  for (let no = anda.nextNode(); no; no = anda.nextNode()) {
    const e = getComputedStyle(no.parentElement);
    // a largura da fonte (eixo wdth) vai por nome dentro da própria fonte abreviada, que todo navegador entende
    const estica = nomeDaLargura(e.fontStretch);
    const fonte = `${e.fontStyle} ${e.fontWeight} ${estica} ${e.fontSize} ${e.fontFamily}`;
    const caixaAlta = e.textTransform === 'uppercase';
    const corpo = parseFloat(e.fontSize);
    const sobe = subida(fonte, estica);
    const obedece = canvasEstica(fonte, estica);
    const espaco = parseFloat(e.letterSpacing) || 0; // o DOM soma o espaçamento à caixa de cada letra
    const texto = no.textContent;
    for (let i = 0; i < texto.length;) {
      const n = texto.codePointAt(i) > 0xffff ? 2 : 1;
      const ch = texto.slice(i, i + n);
      faixa.setStart(no, i);
      faixa.setEnd(no, i + n);
      i += n;
      if (!ch.trim()) continue;
      const r = faixa.getClientRects()[0];
      if (!r || !r.width) continue;
      letras.push({ ch: caixaAlta ? ch.toLocaleUpperCase('pt-BR') : ch, x: r.left, base: r.top + sobe, fonte, estica, larg: obedece ? 0 : r.width - espaco });
      x0 = Math.min(x0, r.left); x1 = Math.max(x1, r.right);
      y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom);
      corpoMax = Math.max(corpoMax, corpo);
    }
  }
  if (matriz) { el.style.removeProperty('transform'); if (guardado[0]) el.style.setProperty('transform', guardado[0], guardado[1]); }
  if (!letras.length) return null;

  // o pivô do transform do CSS, em px da tela
  const [ox, oy] = estilo.transformOrigin.split(' ').map(parseFloat);
  const pivo = { x: caixaEl.left + ox, y: caixaEl.top + oy };
  const leva = (x, y) => {
    if (!matriz) return [x, y];
    const dx = x - pivo.x, dy = y - pivo.y;
    return [pivo.x + matriz.a * dx + matriz.c * dy + matriz.e, pivo.y + matriz.b * dx + matriz.d * dy + matriz.f];
  };
  // a caixa do desenho: as letras com folga (a tinta da manuscrita passa da caixa da letra), já com o giro
  const folga = corpoMax * 0.3;
  const cantos = [[x0 - folga, y0 - folga], [x1 + folga, y0 - folga], [x1 + folga, y1 + folga], [x0 - folga, y1 + folga]].map(([x, y]) => leva(x, y));
  let bx0 = Math.min(...cantos.map((c) => c[0])), by0 = Math.min(...cantos.map((c) => c[1]));
  let bx1 = Math.max(...cantos.map((c) => c[0])), by1 = Math.max(...cantos.map((c) => c[1]));
  const k = Math.min(escala, tetoTextura / (bx1 - bx0 + 2), tetoTextura / (by1 - by0 + 2));
  bx0 = Math.floor(bx0 * k) / k; by0 = Math.floor(by0 * k) / k;
  const larg = Math.ceil((bx1 - bx0) * k), alt = Math.ceil((by1 - by0) * k);

  const canvas = document.createElement('canvas');
  canvas.width = larg;
  canvas.height = alt;
  const c = canvas.getContext('2d');
  c.setTransform(k, 0, 0, k, -bx0 * k, -by0 * k);
  if (matriz) {
    c.translate(pivo.x, pivo.y);
    c.transform(matriz.a, matriz.b, matriz.c, matriz.d, matriz.e, matriz.f);
    c.translate(-pivo.x, -pivo.y);
  }
  c.fillStyle = '#fff';
  c.textBaseline = 'alphabetic';
  for (const l of letras) {
    c.font = l.fonte;
    if ('fontStretch' in c) c.fontStretch = l.estica;
    const w = l.larg ? c.measureText(l.ch).width : 0;
    if (w > 0) {
      // canvas sem o eixo de largura: estica a letra até a largura do DOM
      c.save();
      c.translate(l.x, l.base);
      c.scale(l.larg / w, 1);
      c.fillText(l.ch, 0, 0);
      c.restore();
    } else c.fillText(l.ch, l.x, l.base);
  }

  const [mx, my] = leva((x0 + x1) / 2, (y0 + y1) / 2);
  return {
    canvas,
    // caixa do plano na página
    x: bx0 + scrollX, y: by0 + scrollY, larg: larg / k, alt: alt / k,
    // meio do texto na página, linha de base da primeira letra (sem o giro), direção da escrita, comprimento e
    // altura da linha (px)
    meioX: mx + scrollX, meioY: my + scrollY, base: letras[0].base + scrollY,
    angulo: matriz ? Math.atan2(matriz.b, matriz.a) : 0,
    comprimento: x1 - x0, linha: y1 - y0,
  };
}
