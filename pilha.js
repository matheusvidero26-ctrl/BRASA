// A pilha de depoimentos, presa à rolagem. O trilho da seção tem uma tela de altura por cartão e o palco fica preso
// (sticky) enquanto a rolagem atravessa o trilho: o progresso de 0 a 1 dá os cartões, um por tela. O primeiro já está
// na mesa; cada um dos seguintes sobe de baixo da tela inclinado para trás, maior que a mesa e desfocado, e assenta
// reto e nítido; os que ficam embaixo recuam um pouco, sobem (para a borda deles aparecer) e escurecem.
//
// Um valor só, suavizado (uma mola sem ricochete), move todos os cartões: segue a roda de perto e nunca passa do
// ponto. Com "movimento reduzido", nada viaja: cada cartão só aparece no lugar quando chega a vez dele.
import { noRelogio } from './relogio.js';

const ENTRA = 0.72; // fração da tela de cada cartão gasta chegando; no resto ele descansa no lugar
const SEGUE = 0.075; // s: a constante de tempo da suavização
const EMBAIXO = 3; // quantos cartões de cima, no máximo, contam para o de baixo recuar

const limita = (v) => Math.min(1, Math.max(0, v));
const sai = (t) => 1 - (1 - t) ** 3;

// quanto o cartão j já chegou (0 = embaixo da tela, 1 = assentado), com a pilha em v
function chegou(j, v, n) {
  if (j <= 0) return 1;
  return sai(limita((v * Math.max(1, n - 1) - (j - 1)) / ENTRA));
}

export function pilha() {
  const trilho = document.querySelector('.depoimentos__trilho');
  if (!trilho) return;
  const cartoes = [...trilho.querySelectorAll('.cartao')];
  const n = cartoes.length;
  const atual = trilho.querySelector('.depoimentos__atual');
  const cheio = trilho.querySelector('.depoimentos__cheio');
  const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // as imagens dos cartões de baixo da tela: só baixam quando a seção chega perto
  new IntersectionObserver((vistos, obs) => {
    if (!vistos.some((v) => v.isIntersecting)) return;
    for (const img of trilho.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
    obs.disconnect();
  }, { rootMargin: '100% 0px' }).observe(trilho);

  let v = -1, alvo = 0, mostrado = -1;

  function medirAlvo() {
    const r = trilho.getBoundingClientRect();
    const curso = r.height - innerHeight;
    alvo = curso > 0 ? limita(-r.top / curso) : 0;
    return r.bottom > -innerHeight && r.top < innerHeight * 2; // perto da tela?
  }

  function pintar() {
    for (let i = 0; i < n; i++) {
      const c = cartoes[i];
      const a = chegou(i, v, n);
      let acima = 0;
      for (let j = i + 1; j < n; j++) acima += chegou(j, v, n);
      acima = Math.min(EMBAIXO, acima);
      if (reduzido) {
        c.style.transform = a >= 0.5 ? 'none' : 'translateY(120vh)';
        c.style.setProperty('--escuro', 0);
        continue;
      }
      const falta = 1 - a;
      // y em fração da altura da tela (embaixo dela) menos a subida dos cobertos, em fração do cartão
      c.style.transform = `translate3d(0, calc(${(falta * 108).toFixed(3)}vh - ${(acima * 6).toFixed(3)}%), 0) ` +
        `rotateX(${(-falta * 30 + acima * 5).toFixed(3)}deg) scale(${(0.9 + 0.1 * a - acima * 0.05).toFixed(4)})`;
      const desfoque = falta * falta * 12 + acima * 1.1;
      c.style.filter = desfoque > 0.05 ? `blur(${desfoque.toFixed(2)}px)` : '';
      c.style.setProperty('--escuro', (acima * 0.15).toFixed(3));
      // o que está fora da tela não precisa ser pintado
      c.style.visibility = a <= 0.001 ? 'hidden' : '';
    }
    // a contagem: o cartão que está na frente
    let frente = 0;
    for (let j = 1; j < n; j++) if (chegou(j, v, n) > 0.5) frente = j;
    if (frente !== mostrado) {
      mostrado = frente;
      if (atual) atual.textContent = String(frente + 1).padStart(2, '0');
    }
    cheio?.style.setProperty('--quanto', limita(v).toFixed(4));
  }

  noRelogio((tempo, dt) => {
    if (!medirAlvo() && v === alvo) return false;
    if (v < 0 || reduzido) v = alvo;
    else v += (alvo - v) * (1 - Math.exp(-dt / SEGUE));
    if (Math.abs(alvo - v) < 1e-4) v = alvo;
    pintar();
    return v !== alvo;
  }, 2);
}
