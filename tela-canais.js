// A tela da TV dos serviços: um canal por serviço, sintonizado de fora (motion/servicos.js). Mesma cara de
// gl/tela.js (o shader do aparelho lê tex, aspecto, luz, chiado, relogio e linhas), mas sem programação própria:
// a TV fica no canal que mandarem.
//
// A troca: um chiado curto; no meio dele o cartão novo entra só com o número do canal e o prazo, e o nome do
// serviço é digitado letra por letra; com o nome inteiro, a frase aparece embaixo. Uma troca no meio de outra
// recomeça do zero no canal novo. A textura só é refeita quando o desenho muda (uma letra a mais, a frase).
//
//   const tela = criarTelaCanais(gl, { canais, cores, aspecto, inicial });
//   tela.sintonizar(k) · tela.ligar() · tela.trocar() (de novo o mesmo canal) · tela.pintar() · tela.passo(dt, visivel)

const LARGURA = 512;
const CHIADO = 0.18; // duração do chiado, s
const TROCA = 0.08; // em que instante do chiado o cartão troca
const LETRA = 0.045; // s por letra digitada
const FRASE = 0.14; // espera entre a última letra e a frase, s

const NOME = (corpo) => `800 expanded ${corpo}px 'Archivo Variable', 'Archivo', 'Helvetica Neue', Arial, sans-serif`;
const MONO = (corpo) => `500 ${corpo}px 'Geist Mono Variable', ui-monospace, Menlo, monospace`;

export function criarTelaCanais(gl, { canais, cores, aspecto = 4 / 3, inicial = 0 }) {
  const larg = LARGURA, alt = Math.round(LARGURA / aspecto);
  const canvas = document.createElement('canvas');
  canvas.width = larg;
  canvas.height = alt;
  const c = canvas.getContext('2d', { alpha: false });
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(larg, alt))) + 1, gl.RGBA8, larg, alt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

  const tela = { tex, aspecto: larg / alt, luz: 0, chiado: 0, relogio: 0, linhas: Math.round(alt / 7), canal: inicial, fase: 'apagada' };
  let t = 0, ligada = 0, trocou = true, letras = -1, comFrase = false;

  function sobe() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  // quebra a frase em linhas que caibam em `util` px
  function quebrar(texto, util) {
    const linhas = [];
    let linha = '';
    for (const p of texto.split(' ')) {
      const tenta = linha ? `${linha} ${p}` : p;
      if (linha && c.measureText(tenta).width > util) { linhas.push(linha); linha = p; } else linha = tenta;
    }
    if (linha) linhas.push(linha);
    // sem palavra sozinha na última linha
    const n = linhas.length;
    if (n > 1 && !linhas[n - 1].includes(' ')) {
      const ant = linhas[n - 2].split(' ');
      if (ant.length > 2) { linhas[n - 1] = `${ant.pop()} ${linhas[n - 1]}`; linhas[n - 2] = ant.join(' '); }
    }
    return linhas;
  }

  // O cartão do canal k com `n` letras do nome. Fundo tinta; no alto o número do canal (na marca) e o prazo, com
  // um fio; o nome numa linha por palavra, na grotesca larga, com o cursor na marca enquanto digita; a frase no pé.
  function cartao(k, n, frase) {
    const s = canais[k];
    const { tinta, marca, claro } = cores();
    const margem = Math.round(larg * 0.085), util = larg - 2 * margem;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = tinta;
    c.fillRect(0, 0, larg, alt);
    c.textBaseline = 'alphabetic';

    const mono = Math.round(alt * 0.06);
    c.font = MONO(mono);
    c.textAlign = 'left';
    c.fillStyle = marca;
    c.fillText(`CH ${k + 1}`, margem, margem + mono);
    c.textAlign = 'right';
    c.fillStyle = claro;
    c.fillText(String(s.prazo).toUpperCase(), larg - margem, margem + mono);
    c.textAlign = 'left';
    c.fillRect(margem, margem + mono * 1.75, util, Math.max(2, Math.round(alt * 0.005)));

    // o nome: o corpo é o do nome inteiro (não muda enquanto digita)
    const palavras = String(s.nome).toUpperCase().split(' ');
    let corpo = alt * 0.25;
    c.font = NOME(corpo);
    const maior = Math.max(...palavras.map((p) => c.measureText(p).width));
    corpo = Math.min(corpo, corpo * (util / maior));
    c.font = NOME(corpo);
    const passo = corpo * 0.98, topo = margem + mono * 1.75 + alt * 0.08 + corpo * 0.74;
    let resta = n, x = margem, y = topo;
    c.fillStyle = claro;
    palavras.forEach((p, i) => {
      if (resta <= 0 && i > 0) return;
      const parte = p.slice(0, Math.max(0, resta));
      y = topo + i * passo;
      c.fillText(parte, margem, y);
      x = margem + c.measureText(parte).width;
      resta -= p.length + 1;
    });
    if (!frase) {
      c.fillStyle = marca; // o cursor
      c.fillRect(x + corpo * 0.06, y - corpo * 0.72, corpo * 0.42, corpo * 0.74);
    } else {
      const fc = Math.round(alt * 0.058);
      c.font = MONO(fc);
      c.fillStyle = claro;
      const linhas = quebrar(String(s.frase), util);
      linhas.forEach((l, i) => c.fillText(l, margem, alt - margem - (linhas.length - 1 - i) * fc * 1.35));
    }
    sobe();
  }

  const total = () => String(canais[tela.canal].nome).length;

  tela.fontes = Promise.all([document.fonts.load(NOME(64), 'ABC'), document.fonts.load(MONO(24), 'ABC 123')]).catch(() => {});

  function comecar() {
    tela.fase = 'chiado';
    t = 0;
    trocou = false;
  }
  /** Vai para o canal k: chiado, digitação, frase. O pedido mais recente vence. */
  tela.sintonizar = (k) => {
    if (k === tela.canal && tela.fase !== 'apagada') return;
    tela.canal = k;
    if (tela.fase !== 'apagada') comecar();
  };
  tela.ligar = () => { if (tela.fase === 'apagada') { ligada = 0; comecar(); } };
  tela.trocar = () => { if (tela.fase !== 'apagada') comecar(); };
  tela.pintar = () => { if (tela.fase !== 'apagada' && letras >= 0) cartao(tela.canal, letras, comFrase); };

  /** Um passo; fora da tela não anda. Devolve true enquanto precisar de quadros seguidos. */
  tela.passo = (dt, visivel) => {
    if (tela.fase === 'apagada' || !visivel) return false;
    t += dt;
    tela.relogio += dt;
    if (tela.luz < 1) { ligada += dt; tela.luz = Math.min(1, ligada / 0.12); }
    if (tela.fase === 'chiado') {
      if (!trocou && t >= TROCA) {
        trocou = true;
        letras = 0;
        comFrase = false;
        cartao(tela.canal, 0, false);
      }
      tela.chiado = t < 0.04 ? t / 0.04 : t < 0.09 ? 1 : Math.max(0, 1 - (t - 0.09) / (CHIADO - 0.09));
      if (t >= CHIADO) { tela.fase = 'digitando'; tela.chiado = 0; t = 0; }
      return true;
    }
    if (tela.fase === 'digitando') {
      const n = Math.min(total(), Math.floor(t / LETRA) + 1);
      if (n !== letras) { letras = n; cartao(tela.canal, n, false); }
      if (t >= total() * LETRA + FRASE) {
        comFrase = true;
        cartao(tela.canal, letras, true);
        tela.fase = 'canal';
      }
      return true;
    }
    return tela.luz < 1;
  };

  return tela;
}
