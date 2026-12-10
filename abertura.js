// Abertura, por tempo (ela não acelera com gesto nenhum): preto com a estrela nascendo de um ponto e pulsando → a
// estrela volta ao ponto e some → a retícula cresce do meio e a cor da marca toma a tela → o nome entra girado e
// assenta numa mola curta → o aparelho surge em mosaico → a etiqueta aparece por último, num deslize curto → a frase e a
// barra entram.
// Não é pré-carregamento falso: enquanto a estrela pulsa, as fontes e o atlas do aparelho baixam, e a abertura só
// segue quando chegaram. Com ?pronto na URL ela é pulada.
import { curvas, trecho } from './tempo.js';

// os instantes, em segundos a partir de quando a estrela começa a fechar
const SIMBOLO_MINIMO = 1.3; // tempo mínimo do símbolo na tela, desde o carregamento
const RETICULA = [0.16, 1.08];
const NOME = 0.82; // o nome
const GIRO = -0.11; // de onde ela vem: girada (rad), menor e um pouco abaixo
const APARELHO = [1.22, 0.74];
const ADESIVO = [1.9, 0.18]; // a etiqueta: opacidade e 6 px de deslize, sem mola
const FRASE = [2.02, 0.55];
const BARRA = 2.1;
const FIM = 2.75;

// mola curta, com um ricochete só: 0 → passa um pouco de 1 → assenta em 1
const AMORTECE = 0.5, FREQUENCIA = 19;
function mola(t, z = AMORTECE, f = FREQUENCIA) {
  if (t <= 0) return 0;
  const wd = f * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * f * t) * (Math.cos(wd * t) + ((z * f) / wd) * Math.sin(wd * t));
}

export function criarAbertura({ mesa, rolagem, noRelogio }) {
  const html = document.documentElement;
  const simbolo = document.querySelector('.abre');
  const adesivo = document.querySelector('.hero__adesivo');
  const { cena, tintas, aparelhos } = mesa;
  let t0 = -1, acabou = false, fundoTrocou = false;
  const marcos = [[BARRA, 'abre-barra']];

  function aplicar(t) {
    cena.reticula = trecho(t, ...RETICULA);
    const nome = tintas.get('nome');
    if (nome) {
      const m = t >= FIM ? 1 : mola(t - NOME);
      nome.anim.alfa = t >= NOME ? 1 : 0;
      nome.anim.giro = (1 - m) * GIRO;
      nome.anim.escala = 0.6 + 0.4 * m;
      nome.anim.dy = (1 - m) * nome.linha * 0.22;
    }
    const ap = aparelhos.get('hero');
    if (ap) {
      ap.anim.transicao = trecho(t, ...APARELHO);
      ap.anim.escala = 0.9 + 0.1 * trecho(t, ...APARELHO, curvas.saiCubica);
    }
    if (adesivo) {
      const a = trecho(t, ...ADESIVO, curvas.saiCubica);
      adesivo.style.setProperty('--adesivo-alfa', a.toFixed(3));
      adesivo.style.setProperty('--adesivo-dy', `${((1 - a) * 6).toFixed(2)}px`);
    }
    const frase = tintas.get('frase');
    if (frase) {
      frase.anim.alfa = trecho(t, FRASE[0], 0.3);
      frase.anim.dy = (1 - trecho(t, ...FRASE, curvas.saiQuartica)) * 12;
    }
    for (const m of marcos) if (t >= m[0] && !m[2]) { m[2] = true; html.classList.add(m[1]); }
    // o fundo do <html> (o que aparece se a página esticar além do fim) passa do preto à marca quando a retícula
    // chega na borda
    if (t >= RETICULA[0] + RETICULA[1] * 0.8 && !fundoTrocou) { fundoTrocou = true; html.style.backgroundColor = 'var(--marca)'; }
  }

  function terminar() {
    if (acabou) return;
    acabou = true;
    aplicar(FIM + 1);
    cena.mancha = true;
    html.classList.remove('abrindo', ...marcos.map((m) => m[1]));
    rolagem.soltar();
    mesa.pedir();
    dispatchEvent(new Event('abertura:fim'));
  }

  return {
    /** Sem abertura: tudo no estado final. */
    pronta: terminar,
    /** Toca a abertura (chamar quando as fontes e o aparelho já chegaram). */
    tocar() {
      cena.mancha = false;
      rolagem.travar();
      aplicar(0);
      mesa.pedir();
      noRelogio((tempo) => {
        if (acabou) return false;
        if (t0 < 0) {
          if (performance.now() / 1000 < SIMBOLO_MINIMO) return true; // a estrela ainda pulsa
          t0 = tempo;
          simbolo?.classList.add('is-indo');
        }
        const t = tempo - t0;
        if (t >= FIM) { terminar(); return false; }
        aplicar(t);
        mesa.pedir();
        return true;
      }, 2);
    },
  };
}
