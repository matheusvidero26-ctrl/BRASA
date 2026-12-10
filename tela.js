// A tela viva dos aparelhos: um canvas 2D desenhado em código que vira textura. O flipbook (gl/aparelho.js) mapeia
// essa textura em perspectiva sobre o vidro e soma ao render; a separação de cores, as linhas de varredura e o
// chiado da troca de canal são do shader, então aqui a textura só é refeita quando o conteúdo muda.
//
// A programação: ao ligar, a estrela do logo nasce de um ponto (o blip do tubo) e pulsa uma vez; depois os canais,
// um cartão tipográfico por projeto do src/config.js, que trocam sozinhos a cada CANAL segundos com um chiado
// curto. As cores são as do tema.
//
//   const tela = criarTela(gl, { projetos, estrela, cores, aspecto });
//   tela.passo(dt, visivel) → true enquanto houver animação (a estrela nascendo, o chiado)
//   tela.ligar() · tela.trocar() · tela.pintar() (o tema ou as fontes mudaram)
//   tela.tex, tela.aspecto, tela.luz, tela.chiado, tela.relogio, tela.linhas: o que o shader do aparelho lê

const LARGURA = 512; // px do canvas (a altura sai da proporção do vidro)
const CANAL = 8.6; // segundos em cada canal
const ESTRELA = [0.5, 0.62]; // a estrela: nasce em 0,5 s e pulsa uma vez em 0,62 s
const CHIADO = 0.34; // duração do chiado na troca de canal, s
const TROCA = 0.09; // em que instante do chiado o cartão troca

const NOME = (corpo) => `800 expanded ${corpo}px 'Archivo Variable', 'Archivo', 'Helvetica Neue', Arial, sans-serif`;
const MONO = (corpo) => `500 ${corpo}px 'Geist Mono Variable', ui-monospace, Menlo, monospace`;

export function criarTela(gl, { projetos, estrela, cores, aspecto = 4 / 3 }) {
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

  const forma = new Path2D(estrela.d), [, , ladoEstrela] = estrela.viewBox;
  const tela = { tex, aspecto: larg / alt, luz: 0, chiado: 0, relogio: 0, linhas: Math.round(alt / 7), canal: -1, fase: 'apagada' };
  let t = 0, noCanal = 0, trocou = true, avanca = false, sozinha = true;

  // o canvas vai para a textura (só quando o desenho mudou)
  function sobe() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  // contraste entre duas cores '#rrggbb' (a razão de luminância de sempre)
  const luzDe = (cor) => {
    const n = parseInt(cor.replace('#', ''), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a, b) => (Math.max(luzDe(a), luzDe(b)) + 0.05) / (Math.min(luzDe(a), luzDe(b)) + 0.05);

  function estrelaEm(escala, giro) {
    const { tinta, claro } = cores();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = tinta;
    c.fillRect(0, 0, larg, alt);
    const lado = alt * 0.5 * escala;
    c.translate(larg / 2, alt / 2);
    c.rotate(giro);
    c.scale(lado / ladoEstrela, lado / ladoEstrela);
    c.translate(-ladoEstrela / 2, -ladoEstrela / 2);
    c.fillStyle = claro;
    c.fill(forma);
    c.setTransform(1, 0, 0, 1, 0, 0);
    sobe();
  }

  // Um canal: o cartão de um projeto. O nome grande (grotesca larga e pesada, do tamanho que couber), o tipo e o ano
  // em cima e o ramo embaixo, na mono. O fundo roda entre a tinta, a marca e o claro; as letras vão na cor que mais
  // contrasta.
  function cartao(k) {
    const p = projetos[((k % projetos.length) + projetos.length) % projetos.length];
    const { tinta, marca, claro } = cores();
    const fundo = [tinta, marca, claro][k % 3];
    const forte = fundo === tinta ? marca : contraste(claro, fundo) >= contraste(tinta, fundo) ? claro : tinta;
    const fino = fundo === tinta ? claro : fundo === claro && contraste(marca, claro) >= 2.6 ? marca : forte;
    const margem = Math.round(larg * 0.085), util = larg - 2 * margem;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = fundo;
    c.fillRect(0, 0, larg, alt);
    c.textBaseline = 'alphabetic';

    const mono = Math.round(alt * 0.064);
    c.font = MONO(mono);
    c.fillStyle = fino;
    c.textAlign = 'left';
    c.fillText(String(p.tipo).toUpperCase(), margem, margem + mono);
    c.textAlign = 'right';
    c.fillText(String(p.ano), larg - margem, margem + mono);
    c.textAlign = 'left';
    c.fillText(String(p.ramo ?? '').toUpperCase(), margem, alt - margem);
    c.fillRect(margem, margem + mono * 1.75, util, Math.max(2, Math.round(alt * 0.006)));

    const nome = String(p.nome).toUpperCase();
    let corpo = alt * 0.42;
    c.font = NOME(corpo);
    const medida = c.measureText(nome);
    corpo *= Math.min(1, util / (medida.actualBoundingBoxLeft + medida.actualBoundingBoxRight));
    c.font = NOME(corpo);
    const m = c.measureText(nome);
    c.fillStyle = forte;
    c.fillText(nome, margem + m.actualBoundingBoxLeft, alt * 0.56 + m.actualBoundingBoxAscent / 2);
    sobe();
  }

  // as fontes dos cartões: quem monta a tela espera por elas antes de ligar
  tela.fontes = Promise.all([document.fonts.load(NOME(64), 'ABC'), document.fonts.load(MONO(24), 'ABC 123')]).catch(() => {});

  /** Liga a tela: a estrela nasce de um ponto. */
  tela.ligar = () => {
    if (tela.fase !== 'apagada') return;
    tela.fase = 'estrela';
    t = 0;
    estrelaEm(0.03, 0);
  };
  /** Troca de canal, com o chiado. */
  tela.trocar = () => {
    if (tela.fase === 'apagada' || tela.fase === 'estrela') return;
    tela.fase = 'chiado';
    t = 0;
    trocou = false;
    avanca = true;
  };
  /** Refaz o desenho atual (o tema mudou, ou as fontes chegaram). */
  tela.pintar = () => { if (tela.canal >= 0 && tela.fase !== 'estrela') cartao(tela.canal); };
  /** Para os testes: pula direto para um canal, sem animação. */
  tela.fixar = (k) => { tela.fase = 'canal'; tela.canal = k; tela.luz = 1; tela.chiado = 0; sozinha = false; cartao(k); };

  /**
   * Um passo. `visivel` = há um aparelho com tela na tela do visitante (fora dela o canal não anda).
   * Devolve true enquanto precisar de quadros seguidos (a estrela nascendo, o chiado).
   */
  tela.passo = (dt, visivel) => {
    if (tela.fase === 'apagada' || !visivel) return false;
    t += dt;
    tela.relogio += dt;
    if (tela.fase === 'estrela') {
      tela.luz = Math.min(1, t / 0.12);
      if (t < ESTRELA[0]) {
        estrelaEm(0.03 + 0.97 * (1 - (1 - t / ESTRELA[0]) ** 4), 0); // saída quártica
      } else if (t < ESTRELA[0] + ESTRELA[1]) {
        const s = Math.sin(((t - ESTRELA[0]) / ESTRELA[1]) * Math.PI); // um pulso: encolhe, gira um nada e volta
        estrelaEm(1 - 0.3 * s, 0.21 * s);
      } else {
        tela.canal = 0;
        tela.fase = 'chiado';
        t = 0;
        trocou = false;
        avanca = false; // o primeiro canal entra com o chiado, sem pular para o seguinte
      }
      return true;
    }
    if (tela.fase === 'chiado') {
      if (!trocou && t >= TROCA) {
        trocou = true;
        if (avanca) tela.canal = (tela.canal + 1) % projetos.length;
        cartao(tela.canal);
        noCanal = 0;
      }
      // sobe depressa, segura um instante e cai
      tela.chiado = t < 0.05 ? t / 0.05 : t < 0.13 ? 1 : Math.max(0, 1 - (t - 0.13) / (CHIADO - 0.13));
      if (t >= CHIADO) { tela.fase = 'canal'; tela.chiado = 0; }
      return true;
    }
    if (sozinha) noCanal += dt;
    if (noCanal >= CANAL) tela.trocar();
    return false;
  };

  return tela;
}
