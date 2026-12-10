// Serviços: a lista é o seletor de canais da TV ao lado. A linha ativa (hover, foco de teclado; a primeira por
// padrão) fica escura e a TV sintoniza o canal dela; saindo da lista, a TV fica no último. No toque, sem hover, a
// ativa é a linha mais perto do meio da tela, com folga para não ficar trocando na divisa entre duas.
import { criarTelaCanais } from '../gl/tela-canais.js';
import { acordar } from './relogio.js';

const FOLGA = 28; // px que a vizinha precisa ganhar da ativa para tomar o lugar, no toque

export function servicos({ itens }) {
  const linhas = [...document.querySelectorAll('.servicos__linha')];
  let ativa = 0, tela = null;

  function ativar(k) {
    if (k === ativa || k < 0) return;
    linhas[ativa]?.classList.remove('is-ativa');
    ativa = k;
    linhas[k].classList.add('is-ativa');
    tela?.sintonizar(k);
    acordar();
  }
  linhas[0]?.classList.add('is-ativa');

  const fino = matchMedia('(hover: hover) and (pointer: fine)');
  linhas.forEach((el, k) => {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') ativar(k); });
    el.addEventListener('focus', () => ativar(k));
  });

  // no toque: a mais perto do meio da tela, só enquanto a seção está à vista
  let aVista = false, pedido = 0;
  function medir() {
    pedido = 0;
    if (fino.matches || !aVista) return;
    const meio = innerHeight / 2;
    const dist = linhas.map((el) => { const r = el.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - meio); });
    const melhor = dist.indexOf(Math.min(...dist));
    if (melhor !== ativa && dist[melhor] + FOLGA < dist[ativa]) ativar(melhor);
  }
  const secao = linhas[0]?.closest('section');
  if (secao) {
    new IntersectionObserver(([e]) => { aVista = e.isIntersecting; if (aVista) medir(); }).observe(secao);
    addEventListener('scroll', () => { if (aVista && !pedido) pedido = requestAnimationFrame(medir); }, { passive: true });
  }

  return {
    /** Dá à TV da seção a tela de canais (chamar antes de os aparelhos baixarem). */
    naTv(estante) {
      estante.telaPropria('servicos', (gl, { cores, aspecto }) => {
        tela = criarTelaCanais(gl, { canais: itens, cores, aspecto, inicial: ativa });
        return tela;
      });
    },
  };
}
