// Aparelho: o flipbook. Os aparelhos do site não são 3D ao vivo: cada um é um plano com 16 renders (uma varredura de
// câmera em volta do objeto) guardados num atlas, e o shader passa de um a outro empurrando os dois quadros vizinhos
// pelos vetores de movimento do atlas e misturando. O giro sai liso com 16 imagens e o acabamento é o do render.
// O formato dos atlas e do meta.json está em fonte/aparelhos/PIPELINE.md; nada do formato fica fixo aqui: grade,
// tamanho do tile, número de folhas de cor, quadro de repouso, cantos da tela e caixa do objeto saem do meta.json.
//
//   const atlas = await carregarAtlas('aparelhos/tv/');        // rede e decodificação, fora do quadro
//   const modelo = criarModelo(gl, atlas);                      // texturas vazias
//   while (!modelo.subir()) await umQuadro();                   // sobe um pedaço por quadro (nada de tranco)
//   const aparelho = criarAparelho(gl, { modelo, giro, tela });
//   aparelho.desenhar({ centro, altura, varredura, transicao, tempo });
//
//   centro     [x, y] do meio do plano, em px do canvas (origem no alto à esquerda)
//   altura     altura do plano em px do canvas (a largura sai da proporção do tile)
//   varredura  −1 a 1: escolhe o par de quadros. 0 é a pose de repouso do meta.json; −1, o primeiro quadro (o
//              aparelho olha para a esquerda); 1, o último
//   transicao  0 a 1: o aparelho surge em mosaico, de baixo para cima pela altura do objeto; 1 = inteiro
//   tempo      segundos, para a flutuação lenta (dois senos de períodos diferentes e ±2° de giro); null = parado
//   e, de quem quiser mais: eixo ([x, y] em volta de que ele gira; sem isso, o centro), tema ([r, g, b] da cor de
//   acento), onda ({ x, z, andamento, forca }: o anel do clique, a partir de um ponto do objeto), aceso (0 a 1: a
//   tela um pouco mais forte, no hover).
//
// O plano sai com alfa pré-multiplicado; o desenho deixa a mistura ligada (ONE, ONE_MINUS_SRC_ALPHA).
import { VERT_TELA, programaDepois } from './gl.js';

const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;   // 0 a 1, com o y para baixo (como a tela)
uniform vec2 uRes, uCentro, uTam, uEixo;
uniform vec2 uGiro;                  // cos e sen do giro no plano da tela
out vec2 vUv;                        // uv do tile, origem embaixo à esquerda (a mesma do meta.json)
void main() {
  vec2 p = uCentro + (aPos - 0.5) * uTam - uEixo;
  p = uEixo + vec2(p.x * uGiro.x - p.y * uGiro.y, p.x * uGiro.y + p.y * uGiro.x);
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  vUv = vec2(aPos.x, 1.0 - aPos.y);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;

uniform sampler2D uCorA;    // RGB reto + alfa: a primeira folha do atlas de cor
uniform sampler2D uCorB;    // a segunda folha (a mesma textura quando o atlas tem uma só)
uniform sampler2D uAux1;    // rg = fluxo até o quadro seguinte, b = posição X no objeto
uniform sampler2D uAux2;    // r = posição Z no objeto, g = tela, b = acento
uniform sampler2D uTela;    // o que passa na tela (gl/tela.js)
uniform vec4 uGrade;        // colunas e linhas dos mapas auxiliares; colunas e linhas de cada folha de cor
uniform vec3 uQuadros;      // quadros − 1, quadros − 2, quadros por folha de cor
uniform float uPasso;       // o ponto da varredura, de 0 a quadros − 1
uniform float uFluxo;       // escala do fluxo (meta.fluxo.escala)
uniform vec4 uMeioTexel;    // meio texel do tile: xy na cor, zw nos auxiliares
uniform float uPre;         // 1 = o navegador entregou a cor já multiplicada pelo alfa
uniform mat3 uCantos;       // uv do tile → uv do conteúdo (a homografia dos quatro cantos da tela)
uniform vec4 uLuzTela;      // brilho do conteúdo (0 = apagada), chiado 0–1, relógio do chiado, linhas de varredura
uniform vec2 uEncaixe;      // quanto o conteúdo encolhe em x e em y para caber no vidro sem esticar (≥ 1)
uniform float uAceso;       // 0 a 1: o tubo um pouco mais aceso (o cursor em cima do aparelho)
uniform vec3 uTema;         // cor de acento do tema, em luz linear
uniform vec3 uVermelho;     // cor de acento dos renders, em luz linear
uniform float uTroca;       // 0 = deixa o acento como veio
uniform vec2 uMosaico;      // transição 0–1 (1 = inteiro); largura ÷ altura do tile
uniform vec4 uOnda;         // X e Z do ponto clicado (0–1 pela caixa do objeto), andamento 0–1, força
uniform vec4 uUnidade;      // xy = tamanho da caixa do objeto em X e Z; zw = uv do tile por unidade do objeto

const float FILEIRAS = 26.0;       // blocos do mosaico na altura do tile
const float ONDA_ALCANCE = 1.36;   // até onde o anel do clique vai, em unidades do objeto
const float ONDA_LARGURA = 0.078;  // meia largura do anel
const float ONDA_EMPURRA = 0.036;  // quanto ele desloca a imagem
const float ONDA_ECO = 0.21;       // um segundo anel, mais fraco, a esta distância atrás do primeiro
const float SEPARA = 0.003;        // separação dos canais de cor na tela, em fração da largura dela

float sorte(vec2 p) { return fract(sin(dot(p, vec2(41.37, 289.13))) * 9173.31); }

// uv do tile → uv do atlas. O atlas é lido como imagem: linha de cima primeiro, quadros da esquerda para a direita.
// O uv fica preso meio texel para dentro do tile, para o filtro não buscar o quadro vizinho.
vec2 noAtlas(float quadro, vec2 uv, vec2 grade, vec2 meioTexel) {
  uv = clamp(uv, meioTexel, 1.0 - meioTexel);
  return vec2((mod(quadro, grade.x) + uv.x) / grade.x, (floor(quadro / grade.x) + 1.0 - uv.y) / grade.y);
}
// a cor de um quadro, já multiplicada pelo alfa. O desvio entre as folhas depende só de um uniform: a derivada que
// escolhe o mipmap continua definida.
vec4 cor(float quadro, vec2 uv) {
  float folha = floor(quadro / uQuadros.z);
  vec2 p = noAtlas(quadro - folha * uQuadros.z, uv, uGrade.zw, uMeioTexel.xy);
  vec4 c = folha < 0.5 ? texture(uCorA, p) : texture(uCorB, p);
  return uPre > 0.5 ? c : vec4(c.rgb * c.a, c.a);
}
vec4 corChapada(float quadro, vec2 uv) {
  float folha = floor(quadro / uQuadros.z);
  vec2 p = noAtlas(quadro - folha * uQuadros.z, uv, uGrade.zw, uMeioTexel.xy);
  vec4 c = folha < 0.5 ? textureLod(uCorA, p, 3.0) : textureLod(uCorB, p, 3.0);
  return uPre > 0.5 ? c : vec4(c.rgb * c.a, c.a);
}
vec3 aux1(float quadro, vec2 uv) { return texture(uAux1, noAtlas(quadro, uv, uGrade.xy, uMeioTexel.zw)).rgb; }
vec3 aux2(float quadro, vec2 uv) { return texture(uAux2, noAtlas(quadro, uv, uGrade.xy, uMeioTexel.zw)).rgb; }
// o vetor até o quadro seguinte, em unidades de tile, com o y para cima
vec2 fluxo(float quadro, vec2 uv) { return (aux1(quadro, uv).rg - 0.5) * 2.0 * uFluxo; }

// A cor do aparelho num ponto do tile, no instante b entre os quadros i e i + 1. O ponto que está em uv saiu de ua
// no quadro i e chega a ub no i + 1: os dois quadros são lidos no MESMO ponto do objeto e misturados. O objeto gira,
// então o caminho é um arco e não uma reta: a diferença entre este passo e o seguinte (fb − fa) dá a flecha dele.
vec4 corEm(vec2 uv, float i, float b, out vec2 ua, out vec2 ub) {
  vec2 fa = fluxo(i, uv), fb = fluxo(i + 1.0, uv);
  vec2 curva = 0.5 * (fb - fa) * b * (1.0 - b);
  ua = uv + curva - fa * b;
  ub = uv + curva + fa * (1.0 - b);
  return mix(cor(i, ua), cor(i + 1.0, ub), b);
}

vec3 paraLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 paraTela(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  float passo = clamp(uPasso, 0.0, uQuadros.x);
  float i = min(floor(passo), uQuadros.y);
  float b = passo - i;
  vec2 uv = vUv, ua, ub;
  vec4 c;
  float crista = 0.0;

  if (uOnda.w > 0.0) {
    // A onda do clique: um anel que cresce a partir do ponto clicado, medido no próprio objeto (os mapas de posição
    // dizem que ponto dele está em cada pixel). Ele desloca a imagem como uma lente que passa: empurra para fora
    // antes da crista e puxa de volta depois. Cada canal de cor é deslocado um pouco diferente.
    vec2 pos = mix(vec2(aux1(i, uv).b, aux2(i, uv).r), vec2(aux1(i + 1.0, uv).b, aux2(i + 1.0, uv).r), b);
    vec2 d = (pos - uOnda.xy) * uUnidade.xy;
    float r = length(d);
    float raio = ONDA_ALCANCE * (1.0 - pow(1.0 - uOnda.z, 1.75));   // sai depressa e freia
    float x = (r - raio) / ONDA_LARGURA, eco = (r - raio + ONDA_ECO) / ONDA_LARGURA;
    float some = uOnda.w * pow(1.0 - uOnda.z, 1.3);
    float c1 = exp(-x * x) * some, c2 = exp(-eco * eco) * some * 0.45;
    crista = c1 + c2;
    vec2 empurra = d / max(r, 1e-4) * ((x * c1 + eco * c2) * ONDA_EMPURRA) * uUnidade.zw;
    vec2 xa, xb;
    vec4 cr = corEm(uv + empurra * 1.45, i, b, xa, xb);
    vec4 cb = corEm(uv + empurra * 0.55, i, b, xa, xb);
    uv += empurra;
    c = corEm(uv, i, b, ua, ub);
    c = vec4(cr.r, c.g, cb.b, max(c.a, max(cr.a, cb.a)));
  } else {
    c = corEm(uv, i, b, ua, ub);
  }

  vec3 m2 = mix(aux2(i, ua), aux2(i + 1.0, ub), b);
  float tela = smoothstep(0.55, 0.9, m2.g);     // apertada: melhor um fio de vidro preto que conteúdo na moldura
  float acento = smoothstep(0.08, 0.4, m2.b);   // folgada: pega o pixel de borda da peça

  float inteiro = 1.0;
  if (uMosaico.x < 0.9995) {
    // Mosaico: o tile em blocos. Cada bloco acende chapado (a cor média dele), clareia e só depois fica nítido. A
    // ordem é a altura do objeto, de baixo para cima, com um pouco de sorte para a frente não ser uma linha reta.
    vec2 grade = vec2(floor(FILEIRAS * uMosaico.y + 0.5), FILEIRAS);
    vec2 bloco = floor(vUv * grade);
    vec2 meio = (bloco + 0.5) / grade;
    float j = b < 0.5 ? i : i + 1.0;
    float ordem = aux2(j, meio).r * 0.7 + sorte(bloco) * 0.3;
    float k = clamp((uMosaico.x * 1.42 - ordem) / 0.42, 0.0, 1.0);
    inteiro = smoothstep(0.5, 1.0, k);
    c = mix(corChapada(j, meio), c, inteiro);
    c.rgb += c.a * 0.34 * (1.0 - smoothstep(0.1, 0.75, k));   // o bloco recém-aceso brilha
    c *= smoothstep(0.0, 0.16, k);
  }

  float alfa = c.a;
  vec3 luz = paraLinear(c.rgb / max(alfa, 1e-4));

  // Acento por tema: o render traz as peças de acento em vermelho puro. Separa o que é tinta (difuso) do que é
  // brilho (branco, igual nos três canais) e repinta só a tinta com a cor da marca.
  if (uTroca > 0.0) {
    float brilho = min(luz.g, luz.b);
    float difuso = max(luz.r - brilho, 0.0) / uVermelho.r;
    brilho = max(brilho - difuso * min(uVermelho.g, uVermelho.b), 0.0);
    luz = mix(luz, difuso * uTema + brilho, acento * inteiro * uTroca);
  }

  // Tela viva: o conteúdo entra em perspectiva (a homografia dos cantos da tela neste ponto da varredura) e é SOMADO
  // ao render, em luz linear: o vidro preto já traz os reflexos, que continuam por cima.
  if (uLuzTela.x > 0.0) {
    vec3 q = uCantos * vec3(uv, 1.0);
    vec2 st = clamp(q.xy / (abs(q.z) < 1e-5 ? 1e-5 : q.z), -1.0, 2.0);
    vec2 beira = smoothstep(vec2(0.0), fwidth(st), st) * smoothstep(vec2(0.0), fwidth(st), 1.0 - st);
    float chiado = uLuzTela.y;
    // na troca de canal a imagem rasga em faixas e some no chuvisco
    float faixa = sorte(vec2(floor(st.y * 27.0), floor(uLuzTela.z * 31.0)));
    // o cartão foi desenhado para um vidro de outra proporção? Ele fica inteiro no meio, e a cor da borda dele (a
    // textura repete a última coluna) preenche o que sobra
    vec2 p = (vec2(st.x + (faixa - 0.5) * 0.3 * chiado * chiado, 1.0 - st.y) - 0.5) * uEncaixe + 0.5;
    float separa = SEPARA * (1.0 + 5.0 * chiado + 9.0 * crista);
    vec3 imagem = paraLinear(vec3(texture(uTela, p + vec2(separa, 0.0)).r, texture(uTela, p).g, texture(uTela, p - vec2(separa, 0.0)).b));
    float chuvisco = sorte(floor(st * vec2(134.0, 106.0)) + floor(uLuzTela.z * 53.0) * vec2(7.31, 3.77));
    imagem = mix(imagem, vec3(chuvisco * chuvisco * 0.8), chiado);
    // linhas de varredura (somem quando ficam menores que uns 3 px, para não virar moiré) e as bordas mais escuras
    float fina = 1.0 - smoothstep(0.22, 0.45, fwidth(st.y) * uLuzTela.w);
    imagem *= 1.0 - 0.2 * fina * (0.5 + 0.5 * cos(st.y * uLuzTela.w * 6.28318));
    // no hover o tubo acende: a imagem ganha força e o preto do vidro deixa de ser preto
    imagem = imagem * (1.0 + 0.3 * uAceso) + vec3(0.026, 0.024, 0.022) * uAceso;
    vec2 meio = st - 0.5;
    imagem *= 1.0 - 0.55 * dot(meio, meio);
    luz += tela > 0.0 ? imagem * (tela * beira.x * beira.y * uLuzTela.x * inteiro) : vec3(0.0);
  }

  luz *= 1.0 + 0.45 * crista;   // a crista da onda pega luz
  o = vec4(paraTela(luz) * alfa, alfa);
}`;

const GRAU = Math.PI / 180, VOLTA = Math.PI * 2;
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const SEM_CONVERSAO = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
// um PNG de 2 × 1: um pixel transparente de cor (255, 128, 0) e um meio transparente (200, 100, 50, 128). Serve para
// saber como este navegador entrega o alfa (ver alfaReto)
const PROVA = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP438DAcCLFqAEAELEDXgH3WnAAAAAASUVORK5CYII=';

async function imagem(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  // sem multiplicar pelo alfa e sem converter cor: os canais são dados, não só imagem. A cor do atlas vem sangrada
  // para fora da silhueta (mora onde o alfa é zero); multiplicar a apagaria e a borda ganharia um halo escuro.
  return createImageBitmap(await r.blob(), SEM_CONVERSAO);
}

const atlas = new Map();
/**
 * Busca o meta.json e os atlas de `base` (a pasta do aparelho, com a barra no fim) e decodifica tudo fora do quadro.
 * Quem pede o mesmo aparelho duas vezes recebe a mesma promessa.
 */
export function carregarAtlas(base) {
  if (!atlas.has(base)) {
    atlas.set(base, (async () => {
      const meta = await fetch(`${base}meta.json`).then((r) => {
        if (!r.ok) throw new Error(`${base}meta.json: ${r.status}`);
        return r.json();
      });
      const folhas = meta.folhas ?? 1;
      const nomes = folhas === 1 ? ['cor'] : Array.from({ length: folhas }, (_, f) => `cor-${f}`);
      const prova = createImageBitmap(new Blob([Uint8Array.from(atob(PROVA), (ch) => ch.charCodeAt(0))], { type: 'image/png' }), SEM_CONVERSAO);
      const [aux1, aux2, ...cor] = await Promise.all(['aux1', 'aux2', ...nomes].map((n) => imagem(`${base}${n}.webp`)));
      return { base, meta, cor, aux1, aux2, prova: await prova.catch(() => null) };
    })());
  }
  return atlas.get(base);
}

// Como este navegador entrega o alfa de uma imagem pedida sem multiplicar: 'reto' (o certo: a cor fica como no
// arquivo) ou 'multiplicado' (ele multiplicou assim mesmo; aí o shader lê a cor como pré-multiplicada, que também
// filtra sem halo).
function alfaReto(gl, prova) {
  if (!prova) return true;
  const tex = gl.createTexture(), fbo = gl.createFramebuffer(), px = new Uint8Array(8);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, prova);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.readPixels(0, 0, 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteTexture(tex);
  prova.close?.();
  return px[4] > 150; // o pixel meio transparente continua com 200 de vermelho (multiplicado, cairia para ~100)
}

// o que é um por contexto: os dois programas (compilam sem segurar a página) e o plano
const porContexto = new WeakMap();
function recursos(gl) {
  if (!porContexto.has(gl)) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    // uma textura de 1 × 1, preta, para o aparelho sem tela viva
    const vazia = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, vazia);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    porContexto.set(gl, { prog: programaDepois(gl, VERT, FRAG), leitor: programaDepois(gl, VERT_TELA, LEITOR_FRAG), vao, vazia });
  }
  return porContexto.get(gl);
}
/** Manda compilar o programa do flipbook já (para estar pronto quando o primeiro atlas chegar). */
export const prepararAparelhos = (gl) => { recursos(gl); };

// Homografia que leva o quadrado unitário aos quatro cantos (baixo-esq, baixo-dir, cima-dir, cima-esq), já invertida:
// uv do tile → uv do conteúdo. Em colunas, como o GLSL espera (a escala não importa: o shader divide por w).
function homografiaInversa([p0, p1, p2, p3], m) {
  const dx1 = p1[0] - p2[0], dy1 = p1[1] - p2[1], dx2 = p3[0] - p2[0], dy2 = p3[1] - p2[1];
  const sx = p0[0] - p1[0] + p2[0] - p3[0], sy = p0[1] - p1[1] + p2[1] - p3[1];
  const det = dx1 * dy2 - dy1 * dx2;
  const g = (sx * dy2 - sy * dx2) / det, h = (dx1 * sy - dy1 * sx) / det;
  const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + h * p3[0], c = p0[0];
  const d = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + h * p3[1], f = p0[1];
  m[0] = e - f * h; m[1] = f * g - d; m[2] = d * h - e * g;
  m[3] = c * h - b; m[4] = a - c * g; m[5] = b * g - a * h;
  m[6] = b * f - c * e; m[7] = c * d - a * f; m[8] = a * e - b * d;
  return m;
}

const PEDACO = 4.2e6; // quantos pixels de textura sobem por quadro (uma faixa da imagem)
const MAPA = 8; // os mapas que ficam na memória (silhueta e posição) têm 1/8 do tile

/**
 * O modelo: as texturas de um atlas e o que a página precisa saber dele sem perguntar à GPU (a silhueta de cada
 * quadro, para o clique; a posição no objeto, para a onda; onde o objeto pousa e quanto mede dentro do tile).
 * As texturas nascem vazias: `subir()` faz um pedaço do trabalho por chamada e devolve true quando acabou.
 */
export function criarModelo(gl, { base, meta, cor, aux1, aux2, prova }) {
  const [tl, ta] = Array.isArray(meta.tile) ? meta.tile : [meta.tile, meta.tile];
  const quadros = meta.quadros, colunas = meta.colunas, linhas = meta.linhas, folhas = cor.length;
  if (folhas > 2) throw new Error(`${base}: o shader lê no máximo duas folhas de cor`);
  const reto = alfaReto(gl, prova);
  const { min, max } = meta.caixa;
  const modelo = {
    base, meta, tile: [tl, ta], forma: tl / ta, quadros, pronto: false, pre: reto ? 0 : 1,
    /** o ponto da varredura (0 a quadros − 1) em que o aparelho está na pose de repouso */
    repouso: meta.frente ?? (quadros - 1) / 2,
    /** a caixa do objeto em X e Z, em unidades do modelo */
    caixa: [max[0] - min[0], max[2] - min[2]],
    tela: meta.tela,
    vermelho: (() => { const n = parseInt(meta.acento.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => linear(v / 255)); })(),
    apoio: null, alfa: null, posX: null, posZ: null, celulas: [Math.round(tl / MAPA), Math.round(ta / MAPA)],
  };

  const textura = (img, niveis) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, niveis, gl.RGBA8, img.width, img.height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // a cor tem três níveis de mipmap (a margem do tile aguenta: o quadro vizinho não vaza); os mapas, nenhum
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, niveis > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    return t;
  };
  // um pedaço de uma imagem para dentro da textura: as linhas de y a y + alt
  const sobe = (t, img, y, alt) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, img.width, alt, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  };

  const texCor = cor.map((img) => textura(img, 4));
  const texAux1 = textura(aux1, 1), texAux2 = textura(aux2, 1);
  modelo.texturas = [texCor[0], texCor[1] ?? texCor[0], texAux1, texAux2];
  modelo.tileAux = [aux1.width / colunas, aux1.height / linhas];

  // a fila: um pedaço de trabalho por quadro
  const fila = [];
  const emFaixas = (t, img) => {
    const n = Math.max(1, Math.ceil((img.width * img.height) / PEDACO));
    for (let k = 0; k < n; k++) {
      const y = Math.round((img.height * k) / n), fim = Math.round((img.height * (k + 1)) / n);
      fila.push(() => sobe(t, img, y, fim - y));
    }
  };
  cor.forEach((img, f) => {
    emFaixas(texCor[f], img);
    fila.push(() => { gl.bindTexture(gl.TEXTURE_2D, texCor[f]); gl.generateMipmap(gl.TEXTURE_2D); });
  });
  emFaixas(texAux1, aux1);
  emFaixas(texAux2, aux2);
  fila.push(() => { for (const img of [...cor, aux1, aux2]) img.close?.(); }); // as imagens decodificadas já estão na GPU
  // os mapas da memória e as medidas de pouso, lidos de volta das texturas
  const mapas = criarMapas(gl, modelo, modelo.texturas);
  fila.push(mapas.pedir, mapas.colher);
  fila.push(() => recursos(gl).prog.pronto());

  /** Quanto cada pedaço levou, em ms (para conferir que nenhum segura um quadro). */
  modelo.tempos = [];
  /** Faz um pedaço do trabalho. Devolve true quando o modelo está pronto para desenhar. */
  modelo.subir = () => {
    if (modelo.pronto) return true;
    const passo = fila[0], antes = performance.now();
    const feito = passo() !== false; // quem depende da GPU (a leitura dos mapas, o programa) repete até ela acabar
    modelo.tempos.push(+(performance.now() - antes).toFixed(1));
    if (feito) fila.shift();
    modelo.pronto = fila.length === 0;
    return modelo.pronto;
  };

  /** A silhueta: tem aparelho no ponto (u, v) do tile, no ponto `passo` da varredura? */
  modelo.cobre = (u, v, passo) => valor(modelo, modelo.alfa, u, v, passo) > 96;
  /** O ponto do objeto (X e Z, de 0 a 1 pela caixa dele) que aparece em (u, v) do tile. */
  modelo.posicao = (u, v, passo) => [valor(modelo, modelo.posX, u, v, passo) / 255, valor(modelo, modelo.posZ, u, v, passo) / 255];
  /** Os cantos da tela (uv do tile) no ponto `passo` da varredura, entre os dois quadros vizinhos. */
  modelo.cantos = (passo, saida) => {
    const { cantos } = meta.tela;
    const i = Math.min(Math.floor(passo), cantos.length - 2), b = passo - i;
    for (let k = 0; k < 4; k++) {
      saida[k][0] = cantos[i][k][0] + (cantos[i + 1][k][0] - cantos[i][k][0]) * b;
      saida[k][1] = cantos[i][k][1] + (cantos[i + 1][k][1] - cantos[i][k][1]) * b;
    }
    return saida;
  };
  return modelo;
}

// lê um mapa da memória no ponto (u, v) do tile (v para cima), no quadro mais próximo de `passo`
function valor(modelo, mapa, u, v, passo) {
  if (!mapa || u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const [cl, ca] = modelo.celulas, colunas = modelo.meta.colunas;
  const q = Math.min(modelo.quadros - 1, Math.max(0, Math.round(passo)));
  const x = (q % colunas) * cl + Math.min(cl - 1, Math.floor(u * cl));
  const y = Math.floor(q / colunas) * ca + Math.min(ca - 1, Math.floor((1 - v) * ca));
  return mapa[y * colunas * cl + x];
}

// Os mapas da memória (a silhueta e a posição no objeto de cada quadro, em 1/8 do tamanho) e as medidas de pouso.
// Saem das texturas que já subiram, lidas de volta pequenas e SEM esperar pela GPU: o desenho vai para um alvo
// pequeno, os pixels são pedidos para um buffer e uma "cerca" avisa quando ela terminou. Qualquer pergunta à GPU
// feita na hora (ler pixels, conferir um programa ou um framebuffer) travaria a página até todas as texturas
// acabarem de subir, então aqui não há nenhuma. São dois pedaços de trabalho para a fila de criarModelo.
const LEITOR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uCorA, uCorB, uAux1, uAux2;
uniform float uFolhas;
in vec2 vUv; out vec4 o;
void main() {
  // as folhas de cor, uma embaixo da outra; o nível 3 do mipmap é a imagem em 1/8, já filtrada
  float f = min(floor(vUv.y * uFolhas), uFolhas - 1.0);
  vec2 p = vec2(vUv.x, vUv.y * uFolhas - f);
  float alfa = f < 0.5 ? textureLod(uCorA, p, 3.0).a : textureLod(uCorB, p, 3.0).a;
  o = vec4(alfa, texture(uAux1, vUv).b, texture(uAux2, vUv).r, 1.0);
}`;

function criarMapas(gl, modelo, texturas) {
  const [cl, ca] = modelo.celulas;
  const { colunas, linhas } = modelo.meta;
  const larg = cl * colunas, alt = ca * linhas;
  let buffer = null, cerca = null;
  return {
    // desenha os três mapas num alvo de 1/8 (vermelho = silhueta, verde = X, azul = Z) e pede os pixels.
    // Devolve false enquanto o programa que faz esse desenho não acabou de compilar.
    pedir() {
      const { leitor } = recursos(gl);
      if (!leitor.pronto()) return false;
      const vazio = gl.createVertexArray(), tex = gl.createTexture(), fbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, larg, alt);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, larg, alt);
      gl.disable(gl.BLEND);
      gl.useProgram(leitor.p);
      ['uCorA', 'uCorB', 'uAux1', 'uAux2'].forEach((nome, k) => {
        gl.activeTexture(gl.TEXTURE0 + k);
        gl.bindTexture(gl.TEXTURE_2D, texturas[k]);
        gl.uniform1i(leitor.u[nome], k);
      });
      gl.uniform1f(leitor.u.uFolhas, modelo.meta.folhas ?? 1);
      gl.bindVertexArray(vazio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, larg * alt * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, larg, alt, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      cerca = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.deleteVertexArray(vazio);
    },
    // quando a GPU terminou, copia os mapas e mede o pouso. Devolve false enquanto ela não terminou.
    colher() {
      const estado = gl.clientWaitSync(cerca, 0, 0);
      if (estado === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(cerca);
      const px = new Uint8Array(larg * alt * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteBuffer(buffer);
      const alfa = modelo.alfa = new Uint8Array(larg * alt), posX = modelo.posX = new Uint8Array(larg * alt), posZ = modelo.posZ = new Uint8Array(larg * alt);
      for (let k = 0; k < alfa.length; k++) { alfa[k] = px[k * 4]; posX[k] = px[k * 4 + 1]; posZ[k] = px[k * 4 + 2]; }
      pousar(modelo);
      return true;
    },
  };
}

// O pouso, medido no quadro de repouso: a caixa da silhueta, o meio do corpo (a parte de baixo, sem as antenas) e
// quanto do tile vale uma unidade do modelo (a inclinação de "altura no tile" contra "altura no objeto").
function pousar(modelo) {
  const [cl, ca] = modelo.celulas, colunas = modelo.meta.colunas, larg = cl * colunas;
  const q = Math.round(modelo.repouso), qx = (q % colunas) * cl, qy = Math.floor(q / colunas) * ca;
  const a = (x, y) => modelo.alfa[(qy + y) * larg + qx + x];
  let y0 = ca, y1 = -1;
  const larguras = new Int32Array(ca), esq = new Int32Array(ca).fill(cl), dir = new Int32Array(ca).fill(-1);
  // a regressão de v (altura no tile) contra Z (altura no objeto), nos pontos bem dentro da silhueta
  let n = 0, sz = 0, sv = 0, szz = 0, szv = 0;
  for (let y = 0; y < ca; y++) {
    for (let x = 0; x < cl; x++) {
      const v = a(x, y);
      if (v < 128) continue;
      if (x < esq[y]) esq[y] = x;
      if (x > dir[y]) dir[y] = x;
      if (y < y0) y0 = y;
      y1 = y;
      if (v < 235) continue;
      const z = modelo.posZ[(qy + y) * larg + qx + x] / 255, alto = 1 - (y + 0.5) / ca;
      n++; sz += z; sv += alto; szz += z * z; szv += z * alto;
    }
    if (dir[y] >= 0) larguras[y] = dir[y] - esq[y] + 1;
  }
  if (y1 < 0 || n < 9) { modelo.apoio = { u: 0.5, v: 0.08, corpo: 0.75, alto: 1, porUnidade: 0.8 }; return; }
  // o corpo: as linhas com mais de metade da largura maior (as antenas são finas)
  let larga = 0;
  for (let y = y0; y <= y1; y++) larga = Math.max(larga, larguras[y]);
  let topoCorpo = y1, ce = cl, cd = -1;
  for (let y = y1; y >= y0 && larguras[y] > larga * 0.5; y--) { topoCorpo = y; ce = Math.min(ce, esq[y]); cd = Math.max(cd, dir[y]); }
  // a borda de baixo com mais precisão que uma célula: quanto das duas últimas linhas a silhueta cobre
  const cobre = (y) => { let soma = 0; for (let x = ce; x <= cd; x++) soma += a(x, y) / 255; return soma / (cd - ce + 1); };
  const base = y1 + cobre(y1) + (y1 + 1 < ca ? cobre(y1 + 1) : 0);
  const porUnidade = (n * szv - sz * sv) / (n * szz - sz * sz) / modelo.caixa[1]; // alturas de tile por unidade do modelo
  modelo.apoio = {
    u: (ce + cd + 1) / 2 / cl, // o meio do corpo
    v: 1 - base / ca, // a base (v para cima)
    porUnidade,
    corpo: (base - topoCorpo) / ca / porUnidade, // altura do corpo, em unidades do modelo
    alto: (base - y0) / ca / porUnidade, // altura da silhueta inteira, com as antenas
  };
}

/**
 * Um aparelho na tela. `dados` = { modelo, giro, tela }: o modelo (criarModelo), a inclinação de repouso em graus
 * (o do rodapé fica a −14°) e a tela viva (gl/tela.js) que passa nele.
 */
export function criarAparelho(gl, dados) {
  const { modelo, giro = 0, tela = null } = dados;
  const { prog, vao, vazia } = recursos(gl);
  const cantos = [[0, 0], [0, 0], [0, 0], [0, 0]], matriz = new Float32Array(9);
  // o último desenho, para o mouse saber onde o aparelho está
  const ultimo = { cx: 0, cy: 0, larg: 0, alt: 1, ex: 0, ey: 0, cos: 1, sen: 0, passo: modelo.repouso, vale: false };

  /** O ponto da varredura (0 a quadros − 1) de um valor de −1 a 1 (0 = repouso). */
  const passoDe = (v) => {
    const r = modelo.repouso, fim = modelo.quadros - 1;
    const p = v < 0 ? r + v * r : r + v * (fim - r);
    return Math.min(fim, Math.max(0, p));
  };

  function desenhar({ centro, altura, varredura = 0, transicao = 1, tempo = 0, eixo = centro, tema = null, onda = null, aceso = 0 }) {
    if (transicao <= 0 || !modelo.pronto) { ultimo.vale = false; return; }
    const u = prog.u, meta = modelo.meta;
    // flutuação: sobe e desce em dois senos de períodos diferentes; gira ±2° num terceiro (tempo null = parado)
    const parado = tempo == null;
    const sobe = parado ? 0 : (Math.sin((tempo * VOLTA) / 5.3) * 0.011 + Math.sin((tempo * VOLTA) / 8.9 + 1.7) * 0.007) * altura;
    const noPlano = (giro + (parado ? 0 : 2 * Math.sin((tempo * VOLTA) / 7.1 + 0.6))) * GRAU;
    const passo = passoDe(varredura);
    Object.assign(ultimo, { cx: centro[0], cy: centro[1] + sobe, larg: altura * modelo.forma, alt: altura, ex: eixo[0], ey: eixo[1] + sobe, cos: Math.cos(noPlano), sen: Math.sin(noPlano), passo, vale: true });

    gl.useProgram(prog.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (let k = 0; k < 4; k++) {
      gl.activeTexture(gl.TEXTURE0 + k);
      gl.bindTexture(gl.TEXTURE_2D, modelo.texturas[k]);
    }
    const ligada = tela && tela.luz > 0 && transicao >= 1;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, tela ? tela.tex : vazia);
    gl.uniform1i(u.uCorA, 0);
    gl.uniform1i(u.uCorB, 1);
    gl.uniform1i(u.uAux1, 2);
    gl.uniform1i(u.uAux2, 3);
    gl.uniform1i(u.uTela, 4);
    gl.uniform2f(u.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(u.uCentro, ultimo.cx, ultimo.cy);
    gl.uniform2f(u.uTam, ultimo.larg, ultimo.alt);
    gl.uniform2f(u.uEixo, ultimo.ex, ultimo.ey);
    gl.uniform2f(u.uGiro, ultimo.cos, ultimo.sen);
    const folhas = meta.folhas ?? 1;
    gl.uniform4f(u.uGrade, meta.colunas, meta.linhas, meta.colunas, meta.linhas / folhas);
    gl.uniform3f(u.uQuadros, modelo.quadros - 1, modelo.quadros - 2, modelo.quadros / folhas);
    gl.uniform1f(u.uPasso, passo);
    gl.uniform1f(u.uFluxo, meta.fluxo.escala);
    gl.uniform4f(u.uMeioTexel, 0.5 / modelo.tile[0], 0.5 / modelo.tile[1], 0.5 / modelo.tileAux[0], 0.5 / modelo.tileAux[1]);
    gl.uniform1f(u.uPre, modelo.pre);
    gl.uniformMatrix3fv(u.uCantos, false, homografiaInversa(modelo.cantos(passo, cantos), matriz));
    if (ligada) {
      gl.uniform4f(u.uLuzTela, tela.luz, tela.chiado, tela.relogio, tela.linhas);
      gl.uniform1f(u.uAceso, aceso);
      const vidro = modelo.tela.aspecto / tela.aspecto; // > 1: o vidro deste aparelho é mais largo que o cartão
      gl.uniform2f(u.uEncaixe, Math.max(1, vidro), Math.max(1, 1 / vidro));
    } else {
      gl.uniform4f(u.uLuzTela, 0, 0, 0, 1);
    }
    const v = modelo.vermelho;
    gl.uniform3f(u.uVermelho, v[0], v[1], v[2]);
    if (tema) gl.uniform3f(u.uTema, linear(tema[0]), linear(tema[1]), linear(tema[2]));
    gl.uniform1f(u.uTroca, tema ? 1 : 0);
    gl.uniform2f(u.uMosaico, transicao, modelo.forma);
    if (onda) gl.uniform4f(u.uOnda, onda.x, onda.z, onda.andamento, onda.forca);
    else gl.uniform4f(u.uOnda, 0, 0, 0, 0);
    const porUnidade = modelo.apoio.porUnidade;
    gl.uniform4f(u.uUnidade, modelo.caixa[0], modelo.caixa[1], porUnidade / modelo.forma, porUnidade);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * Um ponto do canvas (os mesmos px de `centro`) no último desenho: devolve { u, v } no tile se cair em cima do
   * aparelho (da silhueta, não da caixa), ou null.
   */
  function ponto(x, y) {
    if (!ultimo.vale) return null;
    const dx = x - ultimo.ex, dy = y - ultimo.ey;
    const px = ultimo.ex + dx * ultimo.cos + dy * ultimo.sen - ultimo.cx;
    const py = ultimo.ey - dx * ultimo.sen + dy * ultimo.cos - ultimo.cy;
    const u = px / ultimo.larg + 0.5, v = 0.5 - py / ultimo.alt;
    return modelo.cobre(u, v, ultimo.passo) ? { u, v } : null;
  }
  /** O ponto do objeto (X, Z de 0 a 1) num ponto do tile, no último desenho; sem ponto, o meio da tela dele. */
  function noObjeto(p) {
    if (p) return modelo.posicao(p.u, p.v, ultimo.passo);
    modelo.cantos(ultimo.passo, cantos);
    return modelo.posicao((cantos[0][0] + cantos[2][0]) / 2, (cantos[0][1] + cantos[2][1]) / 2, ultimo.passo);
  }

  return { desenhar, ponto, noObjeto, modelo, proporcao: modelo.forma };
}
