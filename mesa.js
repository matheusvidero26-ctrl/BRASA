// A mesa: um canvas só, atrás do conteúdo, num contexto WebGL2. A cada quadro que precisa, ela desenha nesta ordem:
//   1. as FAIXAS: cada <section data-faixa="hero|conteudo|rodape"> é uma faixa horizontal com duas paletas;
//   2. a MANCHA (gl/fluido.js): não pinta por cima, escolhe ponto a ponto entre as duas paletas da faixa. A borda é
//      dura (a tinta é cortada num limiar) e leva uma franja fina, de cor separada canal a canal;
//   3. a TINTA (gl/tinta.js): os textos do DOM marcados com data-tinta, rasterizados e desenhados como planos, para
//      trocarem de cor dentro da mancha;
//   4. os APARELHOS (gl/estante.js e gl/aparelho.js), por cima de tudo: a mancha passa por trás deles;
// No hero, a CÂMERA (gl/camera.js) gira a cena com o mouse: os textos dele são planos atrás do aparelho, em perspectiva.
//   e, só na abertura, a RETÍCULA (gl/reticula.js), que revela a faixa do hero a partir do preto.
// Na faixa marcada com data-janela (os trabalhos), o lado de dentro da mancha pode virar a JANELA: a foto do projeto
// sob o cursor, com o centro preso a ele, no lugar da cor chapada; a linha ativa ganha o fundo claro e os fios
// pretos entre as linhas também são pintados aqui, só fora da mancha (`janela()`, abaixo).
// Ela só desenha quando algo muda: mancha viva, animação, rolagem, mouse. Com um aparelho na tela e mais nada
// acontecendo, sobra a flutuação dele, a no máximo 60 quadros por segundo; sem aparelho na tela, quadro nenhum.
import { VERT_TELA, programa, hex } from './gl.js';
import { criarFluido } from './fluido.js';
import { rasterizar, esquecerFontes } from './tinta.js';
import { criarEstante } from './estante.js';
import { RETICULA_GLSL } from './reticula.js';
import { criarCamera } from './camera.js';

// as duas paletas de cada tipo de faixa: [fundo, texto] fora e dentro da mancha (papéis de styles/tokens.css)
const PALETAS = {
  hero: { fora: ['marca', 'tinta'], dentro: ['tinta', 'claro'] },
  destaque: { fora: ['marca', 'tinta'], dentro: ['claro', 'tinta'] }, // fundo da marca com texto comum do DOM
  conteudo: { fora: ['papel', 'tinta'], dentro: ['marca', 'tinta'] },
  rodape: { fora: ['tinta', 'marca'], dentro: ['marca', 'tinta'] },
};

const PAPEIS = ['marca', 'tinta', 'papel', 'claro'];

// quanto a borda de cada canal de cor se afasta da borda da mancha, em px (a franja)
const FRANJA = 2.2;

// Leitura da mancha, igual para o fundo e para os textos (a troca de cor tem de cair no mesmo ponto nos dois).
const MANCHA_GLSL = `
uniform sampler2D uTinta;
uniform vec4 uCampo;   // uv do campo = px * xy + zw
uniform vec2 uPontos;  // tamanho do campo em pontos
uniform float uViva, uDpr, uFranja;

// leitura bicúbica (B-spline) do campo de tinta com quatro leituras bilineares: a borda sai lisa mesmo com o campo
// em meia resolução
float tintaEm(vec2 uv) {
  vec2 p = uv * uPontos - 0.5;
  vec2 i = floor(p), f = p - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = 1.0 - g0;
  vec2 h0 = (i - 0.5 + w1 / g0) / uPontos;
  vec2 h1 = (i + 1.5 + w3 / g1) / uPontos;
  return g0.y * (g0.x * texture(uTinta, vec2(h0.x, h0.y)).x + g1.x * texture(uTinta, vec2(h1.x, h0.y)).x)
       + g1.y * (g0.x * texture(uTinta, vec2(h0.x, h1.y)).x + g1.x * texture(uTinta, vec2(h1.x, h1.y)).x);
}

// Dentro da mancha? Um valor por canal de cor (0 ou 1, com um px de passagem). A borda de cada canal cai num lugar
// um pouco diferente (três deslocamentos a 120° um do outro), então onde as duas paletas diferem em mais de um canal
// aparece a franja: uma linha fina de cor separada, que muda de tom conforme o lado da mancha.
vec3 mancha(vec2 px) {
  if (uViva < 0.5) return vec3(0.0);
  float t = tintaEm(px * uCampo.xy + uCampo.zw);
  vec2 g = vec2(dFdx(t), dFdy(t));
  float m = max(length(g), 1e-5);
  float s = (t - 1.0) / m;             // distância até a borda em px de tela (negativa fora)
  vec2 n = g / m;                      // para onde a tinta cresce
  vec3 desvio = vec3(dot(n, vec2(0.0, 1.0)), dot(n, vec2(-0.866, -0.5)), dot(n, vec2(0.866, -0.5)));
  return clamp(s + desvio * (uFranja * uDpr) + 0.5, 0.0, 1.0);
}
`;

const FRAG_FUNDO = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 uCorte;       // px de tela a partir do alto: onde começam a 2ª, a 3ª e a 4ª faixas visíveis
uniform vec3 uFora[4];
uniform vec3 uDentro[4];
uniform vec3 uBreu;
// a janela: duas fotos (a que sai e a que entra) e, sem foto, a cor chapada do projeto
uniform sampler2D uFotoA, uFotoB;
uniform vec4 uJanA, uJanB;   // rgb = cor chapada; a = 1 quando há foto
uniform vec4 uJanEsc;        // tamanho da foto em px de CSS: A em xy, B em zw
uniform vec2 uJanMeio;       // o centro da foto (o cursor, com atraso) em px de CSS do canvas
uniform float uFios[8];      // os fios das linhas: y em px de CSS do canvas
uniform int uNFios;
uniform vec2 uFiosX;         // início e fim dos fios em x
uniform vec2 uVista;         // o canvas em px de CSS
uniform vec3 uJanela;        // x = força, y = mistura de A para B, z = faixa da janela (-1 = nenhuma)
uniform vec4 uRealce;        // a linha ativa: x, y, largura, altura em px de CSS
uniform float uRealceA;
uniform vec3 uClaro;
out vec4 o;
${MANCHA_GLSL}
${RETICULA_GLSL}
vec3 foto(sampler2D t, vec4 j, vec2 esc, vec2 px) {
  if (j.a < 0.5) return j.rgb;
  return textureLod(t, 0.5 + (px - uJanMeio) / esc, 0.0).rgb; // fora da foto, a borda (CLAMP_TO_EDGE)
}
void main() {
  vec2 tela = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 px = tela / uDpr;
  int f = 0;
  if (tela.y >= uCorte.x) f = 1;
  if (tela.y >= uCorte.y) f = 2;
  if (tela.y >= uCorte.z) f = 3;
  vec3 fora = uFora[f], dentro = uDentro[f];
  if (uRealceA > 0.0) {
    vec2 d = step(uRealce.xy, px) * step(px, uRealce.xy + uRealce.zw);
    fora = mix(fora, uClaro, uRealceA * d.x * d.y);
  }
  // os fios: por cima do fundo de fora; dentro da mancha só quando não há foto
  float fio = 0.0;
  if (px.x >= uFiosX.x && px.x < uFiosX.y) {
    for (int i = 0; i < 8; i++) {
      if (i >= uNFios) break;
      fio = max(fio, step(uFios[i], px.y) * step(px.y, uFios[i] + 1.0 - 1e-3));
    }
  }
  fora = mix(fora, uBreu, fio);
  float semFoto = float(f) == uJanela.z ? 1.0 - uJanela.x : 1.0;
  dentro = mix(dentro, uBreu, fio * semFoto);
  if (uJanela.x > 0.0 && float(f) == uJanela.z) {
    vec3 j = mix(foto(uFotoA, uJanA, uJanEsc.xy, px), foto(uFotoB, uJanB, uJanEsc.zw, px), uJanela.y);
    dentro = mix(dentro, j, uJanela.x);
  }
  vec3 cor = mix(fora, dentro, mancha(px));
  if (uRet < 0.9995) {
    // abertura: o preto, e a faixa de trás entrando pela retícula, com uma franja de cor na borda da fusão (uma
    // linha fina logo fora da borda, do água ao violeta e ao magenta)
    float r = reticula(px);
    float s = (r - 1.0) / max(length(vec2(dFdx(r), dFdy(r))), 1e-5);
    float larg = 3.6 * uDpr;
    float t = clamp(-s / larg, 0.0, 1.0);
    vec3 fr = t < 0.5 ? mix(vec3(0.42, 1.0, 0.94), vec3(0.36, 0.34, 1.0), t * 2.0) : mix(vec3(0.36, 0.34, 1.0), vec3(1.0, 0.22, 0.82), t * 2.0 - 1.0);
    cor = mix(uBreu, cor, clamp(s + 0.5, 0.0, 1.0));
    cor = mix(cor, fr, smoothstep(-larg, -larg + 1.0, s) * (1.0 - smoothstep(-0.5, 0.5, s)));
  }
  o = vec4(cor, 1.0);
}`;

const VERT_TEXTO = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform vec2 uRes, uEixo, uDesloca;
uniform vec4 uCaixa;   // x, y, largura, altura em px de tela
uniform vec3 uGiro;    // cos, sen, escala
uniform mat3 uCamera;  // a homografia da câmera do hero (gl/camera.js); fora do hero, a identidade
out vec2 vUv, vLocal;
void main() {
  vec2 p = uCaixa.xy + aPos * uCaixa.zw;
  vec2 r = p - uEixo;
  r = vec2(r.x * uGiro.x - r.y * uGiro.y, r.x * uGiro.y + r.y * uGiro.x) * uGiro.z + uEixo + uDesloca;
  // em coordenadas homogêneas: a placa divide por w e o uv sai com a correção de perspectiva
  vec3 h = uCamera * vec3(r, 1.0);
  gl_Position = vec4(h.x / uRes.x * 2.0 - h.z, h.z - h.y / uRes.y * 2.0, 0.0, h.z);
  vUv = aPos;
  vLocal = aPos * uCaixa.zw;
}`;

const FRAG_TEXTO = `#version 300 es
precision highp float;
uniform vec2 uRes, uMeio;
uniform sampler2D uTexto;
uniform vec3 uCorFora, uCorDentro;
uniform float uAlfa, uLinha;
uniform vec4 uEscrita;   // x = quanto já se escreveu (0–1); y = comprimento da escrita em px; zw = direção
in vec2 vUv, vLocal;
out vec4 o;
${MANCHA_GLSL}
void main() {
  float a = texture(uTexto, vUv).r * uAlfa;
  if (uEscrita.x < 0.9995) {
    // a escrita: uma frente que avança na direção do texto. O meio da linha vai adiante das bordas, como a ponta
    // redonda de um pincel.
    vec2 d = vLocal - uMeio;
    float ao = dot(d, uEscrita.zw) / uEscrita.y + 0.5;
    float atr = dot(d, vec2(-uEscrita.w, uEscrita.z)) / uLinha;
    float curva = 0.3 * uLinha / uEscrita.y;
    float frente = mix(-0.03, 1.03 + curva, uEscrita.x) - curva * 4.0 * atr * atr;
    a *= clamp((frente - ao) * uEscrita.y / 1.6 + 0.5, 0.0, 1.0);
  }
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec3 cor = mix(uCorFora, uCorDentro, mancha(px));
  o = vec4(cor * a, a);
}`;

// réguas: 100svh (a tela "pequena" do celular, que não muda quando a barra do navegador some) e 100lvh
const regua = (altura) => {
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;left:0;top:0;width:0;height:${altura};visibility:hidden;pointer-events:none`;
  document.body.append(d);
  return () => d.offsetHeight || innerHeight;
};

/**
 * Cria a mesa. `colada`: no toque, o canvas anda colado à página (com uma sobra em cima e embaixo) em vez de ficar
 * preso à tela, porque a rolagem nativa não espera o JS; `rolagem()` devolve o scrollY; `ponteiro` é o do
 * motion/ponteiro.js; `acordar()` põe o relógio da página para rodar. O resto vai para a estante dos aparelhos:
 * `projetos` e `estrela` (o que passa na tela deles), `fino` (há mouse) e `base` (a raiz dos arquivos públicos).
 */
export function criarMesa(canvas, { colada = false, rolagem, ponteiro, acordar, projetos, estrela, fino, base }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('sem WebGL2');
  const fluido = criarFluido(gl);
  const progFundo = programa(gl, VERT_TELA, FRAG_FUNDO);
  const progTexto = programa(gl, VERT_TEXTO, FRAG_TEXTO);
  const vazio = gl.createVertexArray(); // o triângulo de tela cheia não usa atributo
  const plano = gl.createVertexArray();
  gl.bindVertexArray(plano);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const tetoTextura = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));

  const telaPequena = regua('100svh'), telaGrande = regua('100lvh');
  const MARGEM = colada ? 130 : 0;
  if (colada) canvas.classList.add('is-colada');
  // a vista: o pedaço da página que o canvas cobre (px de CSS) e os pontos do canvas por px
  const vista = { larg: 0, alt: 0, dpr: 1, y0: 0, tela: 0 };
  const cores = {};
  let faixas = [];
  const tintas = new Map();
  // o que a abertura anima
  const cena = { reticula: 1, mancha: true };
  let suja = true, vivaAntes = false, temFluido = !!fluido, desenhou = false;
  let riscoAntes = null, flutuando = false, desenhoAntes = -1;
  const corFora = new Float32Array(12), corDentro = new Float32Array(12);
  const estante = criarEstante(gl, { vista, cores, ponteiro, rolagem, projetos, estrela, fino, base, acordar: () => { suja = true; acordar(); } });
  const camera = criarCamera({ vista, ponteiro, rolagem, fino });
  const IDENTIDADE = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  // A janela dos trabalhos. Duas texturas que se revezam: a foto nova sobe na que não está na tela e as duas se
  // fundem em FUSAO segundos. A textura só sobe quando a foto muda; sem foto (ainda não baixou ou não existe), vale a
  // cor chapada do projeto. Nada disto roda com a janela fechada.
  const FUSAO = 0.2;
  const jan = {
    i: -1, forca: 0, alvoForca: 0, mix: 1, frente: 1, realce: null, realceA: 0, alvoRealce: 0,
    lados: [0, 1].map(() => ({ tex: gl.createTexture(), cor: [0, 0, 0], foto: null })),
    fotos: new Map(), // slug -> bitmap (ou null, se não existe)
    caixa: new Float32Array(4),
    meio: [0, 0], // o centro da foto em px de CSS da janela do navegador, seguindo o cursor
    fios: new Float32Array(8), nFios: 0, fiosX: [0, 0], acordadaAte: 0,
  };
  const ATRASO = 0.12; // s: o centro da foto alcança o cursor com este atraso (não treme)
  const LARG_FOTO = 0.46; // da largura da tela
  for (const l of jan.lados) {
    gl.bindTexture(gl.TEXTURE_2D, l.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
  const corDe = (cor) => hex(cor);
  // baixa as fotos uma vez (decodificadas fora da linha principal); a que não existe fica null
  function carregarFotos() {
    for (const p of projetos ?? []) {
      if (!p.slug || jan.fotos.has(p.slug)) continue;
      jan.fotos.set(p.slug, undefined);
      fetch(`${base ?? './'}casos/${p.slug}.webp`)
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => (b ? createImageBitmap(b) : null))
        .catch(() => null)
        .then((bmp) => {
          jan.fotos.set(p.slug, bmp);
          // chegou a foto do projeto que está na janela: sobe no lado da frente
          if (bmp && projetos[jan.i]?.slug === p.slug) { pintarLado(jan.lados[jan.frente], p); suja = true; acordar(); }
        });
    }
  }
  function pintarLado(lado, p) {
    lado.cor = corDe(p.cor ?? '#000');
    const bmp = jan.fotos.get(p.slug);
    lado.foto = bmp ? { w: bmp.width, h: bmp.height } : null;
    if (!bmp) return;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, lado.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.activeTexture(gl.TEXTURE0);
  }
  /** Abre a janela no projeto `i` (com `linha`, o elemento que ganha o fundo claro); `i < 0` fecha. */
  function janela(i, linha = null, comFoto = true) {
    jan.realce = linha ?? jan.realce;
    jan.alvoRealce = linha ? 1 : 0;
    jan.alvoForca = i >= 0 && comFoto ? 1 : 0;
    if (i >= 0 && i !== jan.i && projetos?.[i]) {
      carregarFotos();
      if (jan.forca <= 0) {
        // a janela estava fechada: a foto entra direto, sem fusão, já centrada no cursor
        jan.meio = [ponteiro.bruto.x, ponteiro.bruto.y];
        pintarLado(jan.lados[jan.frente], projetos[i]);
        jan.mix = jan.frente;
      } else {
        // a nova sobe no lado de trás e as duas se fundem (no meio de uma fusão, troca a que está entrando)
        if (Math.abs(jan.mix - jan.frente) < 0.5) jan.frente = 1 - jan.frente;
        pintarLado(jan.lados[jan.frente], projetos[i]);
      }
      jan.i = i;
    }
    suja = true;
    acordar();
  }
  // um passo da janela; devolve true enquanto algo anda
  function passoJanela(dt) {
    const k = dt / FUSAO;
    const chega = (v, alvo) => (v < alvo ? Math.min(alvo, v + k) : Math.max(alvo, v - k));
    const antes = jan.forca + jan.mix + jan.realceA;
    let anda = performance.now() < jan.acordadaAte;
    if (jan.forca > 0) {
      const a = 1 - Math.exp(-dt / ATRASO);
      const dx = ponteiro.bruto.x - jan.meio[0], dy = ponteiro.bruto.y - jan.meio[1];
      if (Math.abs(dx) + Math.abs(dy) > 0.05) { jan.meio[0] += dx * a; jan.meio[1] += dy * a; anda = true; }
    }
    jan.forca = chega(jan.forca, jan.alvoForca);
    jan.mix = chega(jan.mix, jan.frente);
    jan.realceA = chega(jan.realceA, jan.alvoRealce);
    if (jan.forca <= 0 && jan.alvoForca <= 0) jan.i = -1;
    return anda || jan.forca + jan.mix + jan.realceA !== antes;
  }
  /** Mantém a mesa desenhando por `ms` (a altura de uma linha abrindo muda os fios). */
  function acordarPor(ms) { jan.acordadaAte = performance.now() + ms; suja = true; acordar(); }
  // os fios dos trabalhos (com a janela ligada, o DOM não os desenha): medidos a cada desenho, com a seção perto da tela
  function medirFios(y0) {
    jan.nFios = 0;
    const secao = document.querySelector('.trabalhos.tem-janela');
    const lista = secao?.querySelector('.trabalhos__lista');
    if (!lista) return;
    const rl = lista.getBoundingClientRect(), topo = scrollY - y0;
    if (rl.bottom + topo < -2 || rl.top + topo > vista.alt + 2) return;
    jan.fiosX = [rl.left, rl.right];
    for (const li of lista.children) if (jan.nFios < 7) jan.fios[jan.nFios++] = li.getBoundingClientRect().top + topo;
    jan.fios[jan.nFios++] = rl.bottom - 1 + topo;
  }
  function ligaJanela(p, y0, faixaJanela) {
    const lado = (l) => [...l.cor, l.foto ? 1 : 0];
    const esc = (l) => {
      const w = vista.larg * LARG_FOTO;
      return [w, l.foto ? (w * l.foto.h) / l.foto.w : w / 1.6];
    };
    medirFios(y0);
    gl.uniform1fv(p.u.uFios, jan.fios);
    gl.uniform1i(p.u.uNFios, jan.nFios);
    gl.uniform2f(p.u.uFiosX, jan.fiosX[0], jan.fiosX[1]);
    gl.uniform3f(p.u.uJanela, jan.forca, jan.mix, jan.forca > 0 ? faixaJanela : -1);
    gl.uniform3fv(p.u.uClaro, cores.claro);
    let a = 0;
    if (jan.realceA > 0 && jan.realce?.isConnected) {
      const r = jan.realce.getBoundingClientRect();
      jan.caixa.set([r.left, r.top + scrollY - y0, r.width, r.height]);
      a = jan.realceA;
    }
    gl.uniform1f(p.u.uRealceA, a);
    gl.uniform4fv(p.u.uRealce, jan.caixa);
    if (jan.forca <= 0) return;
    const [A, B] = jan.lados;
    gl.uniform4fv(p.u.uJanA, lado(A));
    gl.uniform4fv(p.u.uJanB, lado(B));
    gl.uniform4f(p.u.uJanEsc, ...esc(A), ...esc(B));
    gl.uniform2f(p.u.uVista, vista.larg, vista.alt);
    gl.uniform2f(p.u.uJanMeio, jan.meio[0], jan.meio[1] + rolagem() - y0);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, B.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uFotoA, 5);
    gl.uniform1i(p.u.uFotoB, 6);
  }

  function lerCores() {
    const e = getComputedStyle(document.documentElement);
    for (const papel of PAPEIS) cores[papel] = hex(e.getPropertyValue(`--${papel}`));
  }
  // contraste entre dois papéis (a razão de luminância de sempre, de 1 a 21)
  const luz = (papel) => {
    const [r, g, b] = cores[papel].map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a, b) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);
  lerCores(); // a tela dos aparelhos já nasce com as cores do tema

  /** Mede a página: tamanho do canvas, faixas, textos e caixas dos aparelhos. Chamar ao montar e a cada mudança de tamanho. */
  function medir() {
    lerCores();
    vista.larg = document.documentElement.clientWidth;
    vista.tela = telaPequena();
    vista.alt = colada ? telaGrande() + 2 * MARGEM : innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2);
    const TETO = 9.6e6; // pontos: acima disso (telas enormes em retina) a mesa desenha um pouco menor
    if (vista.larg * vista.alt * dpr * dpr > TETO) dpr = Math.sqrt(TETO / (vista.larg * vista.alt));
    vista.dpr = dpr;
    const lw = Math.round(vista.larg * dpr), lh = Math.round(vista.alt * dpr);
    if (canvas.width !== lw || canvas.height !== lh) { canvas.width = lw; canvas.height = lh; }
    canvas.style.width = `${vista.larg}px`;
    canvas.style.height = `${vista.alt}px`;
    if (temFluido && !fluido.medir(vista.larg, vista.alt)) temFluido = false;

    faixas = [...document.querySelectorAll('[data-faixa]')]
      .map((el) => ({ tipo: PALETAS[el.dataset.faixa] ? el.dataset.faixa : 'conteudo', y: el.getBoundingClientRect().top + scrollY, janela: 'janela' in el.dataset }))
      .sort((a, b) => a.y - b.y);

    medirTintas();
    estante.medir();
    camera.medir();
    suja = true;
  }

  // Um plano de tinta: a textura (a cobertura das letras), a caixa na página e o que a abertura anima.
  // `cores` = os papéis [fora, dentro da mancha]; sem isso, valem os do texto da faixa.
  function tinta(nome, vistos, r, el, cores) {
    vistos.add(nome);
    let t = tintas.get(nome);
    if (!t) {
      t = { nome, tex: gl.createTexture(), anim: { giro: 0, escala: 1, dx: 0, dy: 0, alfa: 1, escrita: 1 } };
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      tintas.set(nome, t);
    }
    t.el = el;
    t.vazia = !r;
    t.naCena = el.closest('[data-faixa]')?.dataset.faixa === 'hero'; // os textos do hero andam com a câmera
    if (!r) return;
    const pal = PALETAS[el.closest('[data-faixa]')?.dataset.faixa] ?? PALETAS.conteudo;
    let pedido = (cores ?? '').split(',').map((c) => c.trim()).filter((c) => PAPEIS.includes(c));
    // num tema de marca clara (limão, lilás), a letra clara some no fundo: aí valem as cores de texto da faixa
    if (pedido.length !== 2 || contraste(pedido[0], pal.fora[0]) < 2.2) pedido = [pal.fora[1], pal.dentro[1]];
    Object.assign(t, r, { canvas: null, tw: r.canvas.width, th: r.canvas.height, cores: pedido });
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // o canvas é transparente: assim o vermelho guarda a cobertura
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, r.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  function medirTintas() {
    esquecerFontes();
    const vistos = new Set();
    // textos do DOM: <… data-tinta="nome" [data-cores="fora,dentro"]>
    for (const el of document.querySelectorAll('[data-tinta]')) {
      tinta(el.dataset.tinta, vistos, rasterizar(el, vista.dpr, tetoTextura), el, el.dataset.cores);
    }
    for (const [nome, t] of tintas) if (!vistos.has(nome)) { gl.deleteTexture(t.tex); tintas.delete(nome); }
    suja = true;
  }

  // o cursor vira riscos de tinta. O caminho é medido na PÁGINA (parado na tela com a página rolando, ele risca);
  // no toque, arrastar a página leva o dedo junto com ela, então vale também o caminho na tela.
  function riscar(rol, dt) {
    if (!ponteiro.ativo || !cena.mancha) { riscoAntes = null; return; }
    const agora = { cx: ponteiro.x, cy: ponteiro.y, px: ponteiro.x, py: ponteiro.y + rol };
    const antes = riscoAntes;
    riscoAntes = agora;
    if (!antes) return;
    let dx = agora.px - antes.px, dy = agora.py - antes.py;
    const naTela = Math.hypot(agora.cx - antes.cx, agora.cy - antes.cy);
    if (naTela > Math.hypot(dx, dy)) { dx = agora.cx - antes.cx; dy = agora.cy - antes.cy; }
    const compr = Math.hypot(dx, dy);
    if (compr < 0.12 || compr > 0.7 * Math.hypot(vista.larg, vista.tela)) return; // parado, ou um salto (âncora, troca de aba)
    fluido.risco(agora.px - dx, agora.py - dy, agora.px, agora.py, dx / dt, dy / dt);
  }

  function ligaMancha(p) {
    const viva = temFluido && fluido.viva;
    gl.uniform1f(p.u.uViva, viva ? 1 : 0);
    gl.uniform1f(p.u.uDpr, vista.dpr);
    gl.uniform1f(p.u.uFranja, FRANJA);
    if (viva) {
      const a = fluido.amostra;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, a.tex);
      gl.uniform1i(p.u.uTinta, 0);
      gl.uniform4f(p.u.uCampo, a.escala[0], a.escala[1], a.desvio[0], a.desvio[1]);
      gl.uniform2f(p.u.uPontos, a.pontos[0], a.pontos[1]);
    }
  }

  function desenhar(tempo, rol) {
    const { dpr, y0 } = vista;
    const W = canvas.width, H = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);

    // 1 e 2. faixas e mancha (e a retícula da abertura)
    let p = progFundo;
    gl.useProgram(p.p);
    ligaMancha(p);
    gl.uniform2f(p.u.uRes, W, H);
    let primeira = 0;
    while (primeira < faixas.length - 1 && faixas[primeira + 1].y <= y0) primeira++;
    const corte = [1e9, 1e9, 1e9];
    let faixaJanela = -1;
    for (let i = 0; i < 4; i++) {
      const f = faixas[Math.min(primeira + i, faixas.length - 1)] ?? { tipo: 'hero' };
      if (f.janela && primeira + i < faixas.length) faixaJanela = i;
      const pal = PALETAS[f.tipo];
      corFora.set(cores[pal.fora[0]], i * 3);
      corDentro.set(cores[pal.dentro[0]], i * 3);
      if (i > 0 && primeira + i < faixas.length) corte[i - 1] = Math.round((f.y - y0) * dpr);
    }
    gl.uniform3f(p.u.uCorte, corte[0], corte[1], corte[2]);
    gl.uniform3fv(p.u.uFora, corFora);
    gl.uniform3fv(p.u.uDentro, corDentro);
    gl.uniform3fv(p.u.uBreu, cores.tinta);
    ligaJanela(p, y0, faixaJanela);
    gl.uniform1f(p.u.uRet, cena.reticula);
    if (cena.reticula < 1) {
      const mx = vista.larg / 2, my = rol - y0 + vista.tela / 2;
      gl.uniform2f(p.u.uRetMeio, mx, my);
      gl.uniform1f(p.u.uRetPasso, Math.min(58, Math.max(30, vista.larg / 31)));
      gl.uniform1f(p.u.uRetAlcance, Math.hypot(mx, Math.max(my, vista.alt - my)));
    }
    gl.bindVertexArray(vazio);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3. tinta: as letras do logo e os textos
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const matriz = camera.montar(y0);
    p = progTexto;
    gl.useProgram(p.p);
    ligaMancha(p);
    gl.uniform2f(p.u.uRes, W, H);
    gl.uniform1i(p.u.uTexto, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindVertexArray(plano);
    for (const t of tintas.values()) {
      const a = t.anim;
      if (t.vazia || a.alfa <= 0 || a.escrita <= 0) continue;
      if (t.y - y0 > vista.alt + 200 || t.y + t.alt - y0 < -200) continue;
      const x = Math.round(t.x * dpr), y = Math.round((t.y - y0) * dpr);
      const larg = t.larg * dpr, alt = t.alt * dpr;
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.uniform4f(p.u.uCaixa, x, y, larg, alt);
      gl.uniform2f(p.u.uEixo, t.meioX * dpr, (t.meioY - y0) * dpr);
      gl.uniform2f(p.u.uMeio, (t.meioX - t.x) * dpr, (t.meioY - t.y) * dpr);
      gl.uniform2f(p.u.uDesloca, a.dx * dpr, a.dy * dpr);
      gl.uniform3f(p.u.uGiro, Math.cos(a.giro), Math.sin(a.giro), a.escala);
      gl.uniformMatrix3fv(p.u.uCamera, false, t.naCena ? matriz : IDENTIDADE);
      gl.uniform3fv(p.u.uCorFora, cores[t.cores[0]]);
      gl.uniform3fv(p.u.uCorDentro, cores[t.cores[1]]);
      gl.uniform1f(p.u.uAlfa, a.alfa);
      gl.uniform1f(p.u.uLinha, t.linha * dpr);
      gl.uniform4f(p.u.uEscrita, a.escrita, t.comprimento * dpr, Math.cos(t.angulo), Math.sin(t.angulo));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);

    // 4. aparelhos, por cima (a mancha passa por trás)
    const naTela = estante.desenhar(tempo);
    gl.disable(gl.BLEND);
    return naTela;
  }

  // com a tela a mais de 60 Hz, a flutuação sozinha não precisa de todos os quadros: dois desenhos têm de estar a
  // pelo menos isto um do outro (13 ms deixa passar os quadros de uma tela de 60 e pula um sim, um não numa de 120)
  const ENTRE_FLUTUACOES = 0.013;

  /** Um quadro. Devolve true enquanto precisar de mais quadros (mancha viva, aparelho na tela, animação). */
  function quadro(tempo, dt) {
    const rol = rolagem();
    let y0 = rol;
    if (colada) {
      const fim = Math.max(0, document.documentElement.scrollHeight - vista.alt);
      y0 = Math.round(Math.min(Math.max(rol - MARGEM, 0), fim) * vista.dpr) / vista.dpr;
      if (y0 !== vista.y0 || !desenhou) canvas.style.transform = `translate3d(0, ${y0}px, 0)`;
    }
    const andou = y0 !== vista.y0;
    vista.y0 = y0;

    let viva = false;
    if (temFluido) {
      fluido.mover(y0);
      riscar(rol, dt);
      viva = fluido.passo(tempo, dt);
    }
    // os aparelhos: a mola da varredura, a tela viva, a onda do clique
    const animando = (estante.passo(tempo, dt) | passoJanela(dt) | camera.passo(dt)) > 0;

    if (!suja && !viva && !vivaAntes && !andou && !animando) {
      // nada mudou: sem aparelho na tela, a mesa dorme; com um, sobra a flutuação dele
      if (!flutuando) return false;
      if (tempo - desenhoAntes < ENTRE_FLUTUACOES) return true;
    }
    suja = false;
    vivaAntes = viva;
    desenhoAntes = tempo;
    flutuando = desenhar(tempo, rol);
    if (!desenhou) { desenhou = true; canvas.classList.add('is-pronta'); }
    return viva || flutuando || animando;
  }

  return {
    medir, medirTintas, quadro, vista, cena, tintas, fluido, estante,
    /** Os aparelhos da página, pelo nome do lugar (data-aparelho): a abertura anima `anim` de cada um. */
    aparelhos: estante.lugares,
    /** Baixa os aparelhos da primeira tela; a promessa resolve quando estão prontos para desenhar. */
    carregarAparelhos: () => estante.carregar(),
    /** Algo mudou por fora (a abertura andou, a fonte chegou): desenha no próximo quadro. */
    pedir() { suja = true; },
    janela, acordarPor,
    get temMancha() { return temFluido; },
  };
}
