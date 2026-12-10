// A câmera do hero: a cena é um ambiente 3D que gira com o mouse. O pivô é o aparelho do hero; o nome gigante (e a
// frase) é um plano que fica ATRÁS dele, a PROFUNDIDADE px. Com o mouse à direita a cena gira em torno do eixo
// vertical do pivô: o lado esquerdo do nome chega mais perto (cresce) e a palavra desliza para a esquerda; com o
// mouse embaixo, gira em torno do eixo horizontal e o nome sobe um pouco, com o alto mais perto. O próprio aparelho
// já gira pelo flipbook (a varredura da estante segue o X do cursor), então ele fica no lugar.
//
// Um plano girado e visto em perspectiva vai para a tela por uma homografia (uma matriz 3×3 sobre [x, y, 1]): é ela
// que a mesa aplica aos planos de tinta, no vértice (o uv sai com a correção de perspectiva da própria placa). Em
// repouso a matriz é a identidade, e o desenho é exatamente o de antes.
//
// Só com mouse: no toque (e sem cursor) a cena volta ao repouso.
import { criarMola } from '../motion/mola.js';

// os números da câmera, em frações da largura da tela e em graus
const GIRO_Y = 8; // giro máximo em torno do eixo vertical, com o mouse na borda da tela
const GIRO_X = 3.2; // idem, em torno do eixo horizontal
const PROFUNDIDADE = 0.33; // o plano do nome atrás do pivô
const FOCO = 1.1; // distância da câmera ao plano do nome (quanto menor, mais forte a perspectiva)
const GRAU = Math.PI / 180;

export function criarCamera({ vista, ponteiro, rolagem, fino }) {
  const molaY = criarMola({ amortece: 0.86, frequencia: 4.2 });
  const molaX = criarMola({ amortece: 0.86, frequencia: 4.2 });
  // pivô e adesivo em px da página; a matriz, em pontos do canvas (linhas), e a mesma em colunas para o GLSL
  const pivo = { x: 0, y: 0 };
  const H = new Float64Array(9);
  const colunas = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  let adesivo = null, adesivoEm = null, emRepouso = true;

  /** Mede o pivô (o meio do aparelho do hero) e o ponto de repouso do adesivo. Chamar depois do nome acertado. */
  function medir() {
    const ap = document.querySelector('.hero__aparelho');
    if (ap) {
      const r = ap.getBoundingClientRect();
      pivo.x = r.left + r.width / 2 + scrollX;
      pivo.y = r.top + r.height / 2 + scrollY;
    }
    adesivo = document.querySelector('.hero__adesivo');
    const hero = document.querySelector('.hero');
    if (adesivo && hero && !adesivo.hidden) {
      const h = hero.getBoundingClientRect();
      adesivoEm = { x: h.left + scrollX + parseFloat(adesivo.style.left || 0), y: h.top + scrollY + parseFloat(adesivo.style.top || 0) };
    } else adesivoEm = null;
  }

  /** Um passo: as molas perseguem o mouse. Devolve true enquanto a câmera anda. */
  function passo(dt) {
    let ax = 0, ay = 0;
    if (fino && ponteiro.ativo && ponteiro.tipo === 'mouse') {
      ax = Math.min(1, Math.max(-1, (ponteiro.bruto.x / vista.larg) * 2 - 1));
      ay = Math.min(1, Math.max(-1, (ponteiro.bruto.y / vista.tela) * 2 - 1));
    }
    const anda = molaY.passo(-ax * GIRO_Y * GRAU, dt) | molaX.passo(ay * GIRO_X * GRAU, dt);
    return anda > 0;
  }

  /** Monta a homografia do quadro (y0 = o y da página no alto do canvas) e move o adesivo junto. */
  function montar(y0) {
    const k = vista.dpr;
    const fy = molaY.valor, fx = molaX.valor;
    emRepouso = Math.abs(fy) < 1e-5 && Math.abs(fx) < 1e-5;
    if (emRepouso) {
      H.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    } else {
      const F = FOCO * vista.larg * k, d = PROFUNDIDADE * vista.larg * k;
      const px = pivo.x * k, py = (pivo.y - y0) * k;
      const cx = (vista.larg / 2) * k, cy = (rolagem() - y0 + vista.tela / 2) * k;
      // R = Ry(fy) · Rx(fx)
      const cY = Math.cos(fy), sY = Math.sin(fy), cX = Math.cos(fx), sX = Math.sin(fx);
      const R = [cY, sY * sX, sY * cX, 0, cX, -sX, -sY, cY * sX, cY * cX];
      // um ponto do plano (x, y) vai, relativo ao pivô, para (x − px, y − py, d); girado, volta ao lugar: X, Y, Z
      // afins em (x, y). Projeção: [F·X + cx·Z, F·Y + cy·Z, F + Z].
      const afim = (i, origem) => [R[i * 3], R[i * 3 + 1], -R[i * 3] * px - R[i * 3 + 1] * py + R[i * 3 + 2] * d + origem];
      const X = afim(0, px), Y = afim(1, py), Z = afim(2, -d);
      for (let j = 0; j < 3; j++) {
        H[j] = F * X[j] + cx * Z[j];
        H[3 + j] = F * Y[j] + cy * Z[j];
        H[6 + j] = Z[j] + (j === 2 ? F : 0);
      }
      // normaliza (o canto de baixo à direita em 1): a placa trabalha melhor com números pequenos
      const n = H[8];
      for (let j = 0; j < 9; j++) H[j] /= n;
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) colunas[j * 3 + i] = H[i * 3 + j];

    // o adesivo (DOM) acompanha o ponto do nome onde está colado, e a escala do plano ali
    if (adesivo && adesivoEm) {
      if (emRepouso) {
        adesivo.style.removeProperty('--cam-x');
        adesivo.style.removeProperty('--cam-y');
        adesivo.style.removeProperty('--cam-s');
      } else {
        const x = adesivoEm.x * k, y = (adesivoEm.y - y0) * k;
        const [sx, sy] = projetar(x, y);
        const [sx2] = projetar(x + 10 * k, y);
        adesivo.style.setProperty('--cam-x', `${((sx - x) / k).toFixed(2)}px`);
        adesivo.style.setProperty('--cam-y', `${((sy - y) / k).toFixed(2)}px`);
        adesivo.style.setProperty('--cam-s', ((sx2 - sx) / (10 * k)).toFixed(4));
      }
    }
    return colunas;
  }

  function projetar(x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }

  return { medir, passo, montar, get emRepouso() { return emRepouso; } };
}
