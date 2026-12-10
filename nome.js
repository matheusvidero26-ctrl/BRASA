// O nome gigante vai de margem a margem com qualquer marca, limitado também pela altura da tela. A conta é feita na
// TINTA das letras, não na caixa: o nome é desenhado num corpo de teste (com o mesmo desenhista da mesa), acha-se
// onde a tinta começa e acaba, e daí saem, como variáveis do CSS do hero:
//   · --nome-corpo: o corpo que faz a tinta ocupar a largura (ou a altura, o que for menor) pedida;
//   · --nome-esq e --nome-topo: onde a caixa fica para a tinta cair entre as margens e no alto pedido;
//   · --nome-base: do alto do bloco até a linha de base; --tinta-esq: onde a tinta começa (a frase se pendura aí).
// O adesivo do complemento é preso à caixa da tinta, na âncora do config.js.
import { rasterizar } from '../gl/tinta.js';
import { CONFIG } from '../config.js';

const TESTE = 200; // corpo de teste, px

// a âncora do adesivo: ?sticker=l escolhe outra, ?sticker=0 tira
const pedido = new URLSearchParams(location.search).get('sticker');
const ANCORA = pedido === '0' ? null : CONFIG.adesivo.ancoras[pedido] || CONFIG.adesivo.ancoras[CONFIG.adesivo.ancora];

// a caixa da tinta de um elemento de texto, em px da página, e a linha de base dele
function tinta(el) {
  const r = rasterizar(el, 1);
  if (!r) return null;
  const { width: w, height: h } = r.canvas;
  const d = r.canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 48) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) return null;
  return { x0: r.x + x0, x1: r.x + x1 + 1, y0: r.y + y0, y1: r.y + y1 + 1, base: r.base };
}

/** Acerta o nome à tela. Devolve as medidas da tinta no corpo final (px), para conferir. */
export function ajustarNome() {
  const hero = document.querySelector('.hero');
  const bloco = hero?.querySelector('.hero__bloco');
  const um = hero?.querySelector('.hero__um');
  if (!bloco || !um) return null;
  const larg = document.documentElement.clientWidth;
  const alt = hero.clientHeight;
  const celular = larg <= 760;
  const estilo = getComputedStyle(hero);
  const numero = (nome, reserva) => { const v = parseFloat(estilo.getPropertyValue(nome)); return Number.isFinite(v) ? v : reserva; };
  const esquerda = numero('--margem-esq', 0.06), direita = numero('--margem-dir', 0.06);
  const altura = numero('--tinta-altura', 0.6), topo = numero('--tinta-topo', 0.15);
  hero.style.setProperty('--nome-corpo', `${TESTE}px`);
  hero.style.removeProperty('--nome-esq');
  hero.style.removeProperty('--nome-topo');
  const a = tinta(um);
  if (!a) return null;
  const caixa = bloco.getBoundingClientRect();
  const cx = caixa.left + scrollX, cy = caixa.top + scrollY;
  const w = a.x1 - a.x0, h = a.y1 - a.y0;
  const util = larg * (1 - esquerda - direita);
  // a largura manda; no desktop a altura da tinta também tem teto
  const corpo = Math.min((TESTE * util) / w, celular ? Infinity : (TESTE * alt * altura) / h);
  const k = corpo / TESTE;
  const x0 = larg * esquerda + (util - w * k) / 2; // centrada entre as margens (sobra só quando a altura manda)
  const y0 = alt * topo;
  hero.style.setProperty('--nome-corpo', `${corpo.toFixed(2)}px`);
  hero.style.setProperty('--nome-esq', `${(x0 - (a.x0 - cx) * k).toFixed(2)}px`);
  hero.style.setProperty('--nome-topo', `${(y0 - (a.y0 - cy) * k).toFixed(2)}px`);
  hero.style.setProperty('--nome-base', `${((a.base - cy) * k).toFixed(2)}px`);
  hero.style.setProperty('--tinta-esq', `${x0.toFixed(2)}px`);
  hero.style.setProperty('--tinta-pe', `${(y0 + h * k).toFixed(2)}px`);
  hero.style.setProperty('--tinta-base', `${(y0 + (a.base - a.y0) * k).toFixed(2)}px`);

  const adesivo = hero.querySelector('.hero__adesivo');
  if (adesivo) {
    adesivo.hidden = !ANCORA;
    if (ANCORA) {
      adesivo.style.left = `${(x0 + ANCORA[0] * w * k).toFixed(1)}px`;
      adesivo.style.top = `${(y0 + ANCORA[1] * h * k).toFixed(1)}px`;
      adesivo.style.setProperty('--giro', `${CONFIG.adesivo.giro}deg`);
      // sem encostar no aparelho: se a âncora deixa ele perto demais, ele anda para longe do meio
      const caixaAp = hero.querySelector('.hero__aparelho')?.getBoundingClientRect();
      // só o corpo conta (a faixa das antenas é quase toda vazia)
      const ap = caixaAp && { left: caixaAp.left, right: caixaAp.right, bottom: caixaAp.bottom, width: caixaAp.width,
        top: caixaAp.bottom - (caixaAp.width * numero('--ap-corpo', 0.75)) / numero('--ap-l', 1) };
      const r = adesivo.getBoundingClientRect();
      if (ap && r.right > ap.left && r.left < ap.right && r.bottom > ap.top && r.top < ap.bottom) {
        const folga = 16;
        const dx = r.left + r.width / 2 > ap.left + ap.width / 2 ? ap.right + folga - r.left : ap.left - folga - r.right;
        if ((dx > 0 && r.left < ap.right + folga) || (dx < 0 && r.right > ap.left - folga)) adesivo.style.left = `${(parseFloat(adesivo.style.left) + dx).toFixed(1)}px`;
      }
    }
  }
  return { corpo, largura: w * k, altura: h * k, topo: y0, esquerda: x0 };
}
