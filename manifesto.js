// Manifesto: a frase começa apagada e acende linha por linha quando a seção passa de 65% da tela (por tempo, nunca
// presa à rolagem); os números vêm logo depois. O CSS (manifesto.css) faz a passagem; aqui só se mede em que linha
// cai cada palavra (--linha) e quantas linhas há (--linhas).
import { noMarco } from './marco.js';

export function manifesto() {
  const secao = document.querySelector('.manifesto');
  const frase = secao?.querySelector('.manifesto__frase');
  if (!frase) return;
  // palavra de uma letra só ("a", "o", "e") anda colada à seguinte: não sobra sozinha no fim da linha
  const palavras0 = frase.textContent.trim().split(/\s+/);
  const juntas = [];
  for (let i = 0; i < palavras0.length; i++) juntas.push(palavras0[i].length === 1 && i < palavras0.length - 1 ? `${palavras0[i]}\u00a0${palavras0[++i]}` : palavras0[i]);
  frase.innerHTML = juntas.map((p) => `<span class="manifesto__palavra">${p}</span>`).join(' ');
  const palavras = [...frase.children];

  function medir() {
    let linha = -1, topo = null;
    for (const p of palavras) {
      const y = p.offsetTop;
      if (topo === null || y > topo + 4) { linha++; topo = y; }
      p.style.setProperty('--linha', linha);
    }
    secao.style.setProperty('--linhas', linha + 1);
  }
  medir();
  document.fonts?.ready.then(medir);
  addEventListener('resize', medir);
  noMarco(secao, 0.65, () => secao.classList.add('is-acesa'));
}
