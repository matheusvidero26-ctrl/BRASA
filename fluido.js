// A mancha: um fluido 2D simulado na GPU (o método clássico dos "fluidos estáveis": advecção semi-lagrangiana,
// confinamento de vorticidade e projeção por pressão com Jacobi). Dois campos, os dois em baixa resolução:
//   · velocidade (px da página por segundo), com um ponto a cada PASSO_VEL px;
//   · tinta (quanta tinta há em cada ponto), com um ponto a cada PASSO_TINTA px.
// A mesa corta a tinta num limiar (tinta > 1 = dentro da mancha), então a borda é dura.
//
// A tinta mora no espaço da PÁGINA: quando a página rola, os campos andam junto. Para isso cada campo é uma janela
// sobre a página, do tamanho da tela, cuja origem só anda em passos inteiros de ponto (nada borra ao rolar); o resto
// da divisão vira um desvio na hora de ler.
//
// Enquanto o cursor anda, cai tinta a uma taxa fixa por SEGUNDO (não por px de caminho): risco lento acumula e dura
// mais, risco rápido sai largo mas raso e some logo. Ela cai em forma de "cone macio" (cauda exponencial, mais
// comprida quanto mais rápido o cursor) e some multiplicando por um fator a cada passo; com cauda e sumiço
// exponenciais, a borda recua em velocidade constante, CAUDA / VIDA px por segundo.
import { VERT_TELA, programa, alvo, par } from './gl.js';

// ---- os números da mancha (px da página e segundos) ----
const PASSO_TINTA = 2; // um ponto de tinta a cada 2 px
const JACOBI = 30; // passadas da pressão por quadro (a do quadro anterior serve de palpite, então ela converge ao longo dos quadros)
const VIDA = 0.38; // constante de tempo da tinta (s): em VIDA segundos ela cai a 37%
const VIDA_VEL = 1.2; // idem para a velocidade: o líquido segue andando um bom tempo depois do gesto
const CAUDA = 19; // comprimento da cauda do cone de tinta com o cursor parado (px): é ela que dá a largura do rastro
const CAUDA_RAPIDA = 1.35; // quanto a cauda cresce com a velocidade do cursor
const CARGA_RAPIDA = 0.55; // fração da tinta que o pincel solta quando o cursor passa de ~300 px/s
const MACIO = 16; // arredonda a ponta do cone (px)
const GOTAS = 0.4; // quanto a carga do pincel oscila de um trecho para o outro (o que parte o rastro em gotas)
const RESPINGO_DE = 700; // acima desta velocidade do cursor (px/s) o gesto respinga
const RESPINGOS = 26; // respingos por segundo no gesto bem rápido
const TAXA = 105; // tinta por segundo enquanto o cursor anda devagar
const DEVAGAR = 85; // abaixo desta velocidade (px/s) a taxa cai em proporção: cursor quase parado quase não pinga
const RAIO_VEL = 150; // raio do empurrão na velocidade (px)
const PUXA = 17; // com que pressa o líquido pega a velocidade do cursor (1/s)
const ARRASTO = 1.0; // fração da velocidade do cursor que o líquido pega, até o teto abaixo
const VEL_MAX = 260; // teto da velocidade que o cursor passa ao líquido (px/s): no gesto rápido o rastro fica para trás e a cabeça segue pelo embalo
const VORTICE = 1.5; // força do confinamento de vorticidade
const ESPESSO = 9; // o líquido é espesso: com que pressa a velocidade de um ponto se mistura com a dos vizinhos (1/s)
const TETO = 4000; // teto da tinta num ponto
const SOBREVIDA = 2.4; // depois do último risco, a simulação roda mais este tempo e dorme (s)
const ESTREITA = 0.55; // em tela estreita (celular, no toque), a cauda, a ponta e o raio do empurrão encolhem a esta fração: a mancha do mouse tomaria a tela

// a cauda cresce com a velocidade do cursor: risco rápido sai largo
const cauda = (v) => CAUDA * (1 + CAUDA_RAPIDA * (Math.min(v, 2600) / 1000) ** 0.75);
// e o pincel solta menos tinta: acima de ~300 px/s, pouco mais da metade
const carga = (v) => Math.min(1, v / DEVAGAR) * (CARGA_RAPIDA + (1 - CARGA_RAPIDA) / (1 + (v / 260) ** 4));

const DIST = `
float distTrecho(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}`;

// leva o campo de velocidade pelo próprio fluxo (e acompanha a rolagem: uSalto)
const FRAG_LEVA_VEL = `#version 300 es
precision highp float;
uniform sampler2D uVel;
uniform vec2 uTam, uSalto, uPonto;
uniform float uDt, uFica, uEspesso;
in vec2 vUv; out vec4 o;
void main() {
  vec2 aqui = vUv + uSalto;
  vec2 v = texture(uVel, aqui).xy;
  vec2 de = aqui - v * uDt / uTam;
  vec2 dentro = step(vec2(0.0), de) * step(de, vec2(1.0));
  // líquido espesso: cada ponto puxa um pouco para a média dos quatro vizinhos (e isso apaga o xadrez que a
  // projeção em grade deixa passar)
  vec2 media = 0.25 * (texture(uVel, de + vec2(uPonto.x, 0.0)).xy + texture(uVel, de - vec2(uPonto.x, 0.0)).xy
                     + texture(uVel, de + vec2(0.0, uPonto.y)).xy + texture(uVel, de - vec2(0.0, uPonto.y)).xy);
  o = vec4(mix(texture(uVel, de).xy, media, uEspesso) * (uFica * dentro.x * dentro.y), 0.0, 1.0);
}`;

// o empurrão do cursor: quem está perto do trecho ganha velocidade na direção do cursor, até chegar à velocidade
// alvo. Só acelera: o cursor parando não freia o líquido, que segue pelo embalo.
const FRAG_EMPURRA = `#version 300 es
precision highp float;
uniform sampler2D uVel;
uniform vec2 uTam, uA, uB, uDir;
uniform float uRaio, uForca, uAlvo;
in vec2 vUv; out vec4 o;
${DIST}
void main() {
  vec2 v = texture(uVel, vUv).xy;
  float d = distTrecho(vUv * uTam, uA, uB);
  float w = clamp(exp(-d * d / (uRaio * uRaio)) * uForca, 0.0, 1.0);
  v += uDir * max(0.0, uAlvo - dot(v, uDir)) * w;
  o = vec4(v, 0.0, 1.0);
}`;

const FRAG_ROTACIONAL = `#version 300 es
precision highp float;
uniform sampler2D uVel;
uniform vec2 uPonto;
in vec2 vUv; out vec4 o;
void main() {
  float e = texture(uVel, vUv - vec2(uPonto.x, 0.0)).y;
  float d = texture(uVel, vUv + vec2(uPonto.x, 0.0)).y;
  float c = texture(uVel, vUv - vec2(0.0, uPonto.y)).x;
  float b = texture(uVel, vUv + vec2(0.0, uPonto.y)).x;
  o = vec4(0.5 * ((d - e) - (b - c)), 0.0, 0.0, 1.0);
}`;

// confinamento de vorticidade: devolve aos redemoinhos a energia que a advecção alisa
const FRAG_VORTICE = `#version 300 es
precision highp float;
uniform sampler2D uVel, uRot;
uniform vec2 uPonto;
uniform float uForca;
in vec2 vUv; out vec4 o;
void main() {
  float e = abs(texture(uRot, vUv - vec2(uPonto.x, 0.0)).x);
  float d = abs(texture(uRot, vUv + vec2(uPonto.x, 0.0)).x);
  float c = abs(texture(uRot, vUv - vec2(0.0, uPonto.y)).x);
  float b = abs(texture(uRot, vUv + vec2(0.0, uPonto.y)).x);
  float w = texture(uRot, vUv).x;
  vec2 n = vec2(d - e, b - c);
  n /= length(n) + 1e-4;
  vec2 f = vec2(n.y, -n.x) * w * uForca;
  o = vec4(texture(uVel, vUv).xy + f, 0.0, 1.0);
}`;

const FRAG_DIVERGENCIA = `#version 300 es
precision highp float;
uniform sampler2D uVel;
uniform vec2 uPonto;
in vec2 vUv; out vec4 o;
void main() {
  float e = texture(uVel, vUv - vec2(uPonto.x, 0.0)).x;
  float d = texture(uVel, vUv + vec2(uPonto.x, 0.0)).x;
  float c = texture(uVel, vUv - vec2(0.0, uPonto.y)).y;
  float b = texture(uVel, vUv + vec2(0.0, uPonto.y)).y;
  o = vec4(0.5 * ((d - e) + (b - c)), 0.0, 0.0, 1.0);
}`;

// uma passada de Jacobi da equação da pressão
const FRAG_PRESSAO = `#version 300 es
precision highp float;
uniform sampler2D uPres, uDiv;
uniform vec2 uPonto, uSalto;
uniform float uGuarda;
in vec2 vUv; out vec4 o;
void main() {
  vec2 aqui = vUv + uSalto;
  float e = texture(uPres, aqui - vec2(uPonto.x, 0.0)).x;
  float d = texture(uPres, aqui + vec2(uPonto.x, 0.0)).x;
  float c = texture(uPres, aqui - vec2(0.0, uPonto.y)).x;
  float b = texture(uPres, aqui + vec2(0.0, uPonto.y)).x;
  o = vec4((e + d + c + b) * uGuarda * 0.25 - texture(uDiv, vUv).x * 0.25, 0.0, 0.0, 1.0);
}`;

// tira da velocidade o gradiente da pressão: o que sobra não comprime nem estica o líquido
const FRAG_PROJETA = `#version 300 es
precision highp float;
uniform sampler2D uVel, uPres;
uniform vec2 uPonto;
in vec2 vUv; out vec4 o;
void main() {
  float e = texture(uPres, vUv - vec2(uPonto.x, 0.0)).x;
  float d = texture(uPres, vUv + vec2(uPonto.x, 0.0)).x;
  float c = texture(uPres, vUv - vec2(0.0, uPonto.y)).x;
  float b = texture(uPres, vUv + vec2(0.0, uPonto.y)).x;
  o = vec4(texture(uVel, vUv).xy - 0.5 * vec2(d - e, b - c), 0.0, 1.0);
}`;

// leva a tinta pelo fluxo, acompanha a rolagem e deixa a tinta sumir
const FRAG_LEVA_TINTA = `#version 300 es
precision highp float;
uniform sampler2D uTinta, uVel;
uniform vec2 uTam, uSalto;
uniform vec4 uParaVel;
uniform float uDt, uFica, uSome;
in vec2 vUv; out vec4 o;
void main() {
  vec2 v = texture(uVel, vUv * uParaVel.xy + uParaVel.zw).xy;
  vec2 de = vUv + uSalto - v * uDt / uTam;
  vec2 dentro = step(vec2(0.0), de) * step(de, vec2(1.0));
  float t = texture(uTinta, de).x * dentro.x * dentro.y;
  o = vec4(clamp(t * uFica - uSome, 0.0, ${TETO.toFixed(1)}), 0.0, 0.0, 1.0);
}`;

// a tinta de um trecho do caminho do cursor: cone macio em volta do trecho (soma)
const FRAG_PINGA = `#version 300 es
precision highp float;
uniform vec2 uTam, uA, uB;
uniform float uQuanto, uCauda, uMacio;
in vec2 vUv; out vec4 o;
${DIST}
void main() {
  float d = distTrecho(vUv * uTam, uA, uB);
  float q = sqrt(d * d + uMacio * uMacio) - uMacio;
  o = vec4(uQuanto * exp(-q / uCauda), 0.0, 0.0, 1.0);
}`;

/** Cria o fluido. Devolve null se a placa não desenha em textura de meia precisão (aí a página fica sem mancha). */
export function criarFluido(gl) {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const MEIO = gl.HALF_FLOAT;
  const progs = {
    levaVel: programa(gl, VERT_TELA, FRAG_LEVA_VEL),
    empurra: programa(gl, VERT_TELA, FRAG_EMPURRA),
    rot: programa(gl, VERT_TELA, FRAG_ROTACIONAL),
    vortice: programa(gl, VERT_TELA, FRAG_VORTICE),
    div: programa(gl, VERT_TELA, FRAG_DIVERGENCIA),
    pres: programa(gl, VERT_TELA, FRAG_PRESSAO),
    projeta: programa(gl, VERT_TELA, FRAG_PROJETA),
    levaTinta: programa(gl, VERT_TELA, FRAG_LEVA_TINTA),
    pinga: programa(gl, VERT_TELA, FRAG_PINGA),
  };

  let vel, tinta, pres, div, rot; // os campos
  let passoVel = 6;
  let tamanho = 1; // 1 no computador; ESTREITA em tela estreita (ver medir)
  // tamanho de cada campo em pontos e em px da página; origem (canto do ponto 0,0) na página
  const V = { nx: 0, ny: 0, lx: 0, ly: 0, oy: 0, oyAntes: 0 };
  const T = { nx: 0, ny: 0, lx: 0, ly: 0, oy: 0, oyAntes: 0 };
  let y0 = 0;
  let vidaAte = 0, suja = false, conta = 0;
  const riscos = [];
  // o que a mesa precisa para ler a tinta: uv = pxDaTela * escala + desvio
  const amostra = { tex: null, escala: [0, 0], desvio: [0, 0], pontos: [0, 0] };

  const usa = (prog, destino) => {
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, destino.fbo);
    gl.viewport(0, 0, destino.larg, destino.alt);
  };
  const liga = (prog, nome, unidade, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unidade);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.u[nome], unidade);
  };
  const tela = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function zera(a) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
    gl.viewport(0, 0, a.larg, a.alt);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function limpar() {
    for (const c of [vel.le, vel.escreve, tinta.le, tinta.escreve, pres.le, pres.escreve]) zera(c);
    suja = false;
    riscos.length = 0;
  }

  function origem(campo, passo) {
    campo.oy = Math.floor(y0 / passo) * passo - passo;
  }
  function atualizaAmostra() {
    amostra.tex = tinta.le.tex;
    amostra.escala[0] = 1 / T.lx;
    amostra.escala[1] = 1 / T.ly;
    amostra.desvio[0] = PASSO_TINTA / T.lx;
    amostra.desvio[1] = (y0 - T.oy) / T.ly;
    amostra.pontos[0] = T.nx;
    amostra.pontos[1] = T.ny;
  }

  /** (Re)cria os campos para uma vista de larg × alt px. */
  function medir(larg, alt) {
    // velocidade com ~1/6 da tela no computador; em tela estreita os pontos ficam um pouco menores
    passoVel = larg < 760 ? 4 : 6;
    tamanho = larg < 760 ? ESTREITA : 1;
    const nvx = Math.ceil(larg / passoVel) + 2, nvy = Math.ceil(alt / passoVel) + 3;
    const ntx = Math.ceil(larg / PASSO_TINTA) + 2, nty = Math.ceil(alt / PASSO_TINTA) + 3;
    if (vel && V.nx === nvx && V.ny === nvy && T.nx === ntx && T.ny === nty) return true;
    for (const c of [vel, tinta, pres, div, rot]) c?.solta();
    Object.assign(V, { nx: nvx, ny: nvy, lx: nvx * passoVel, ly: nvy * passoVel });
    Object.assign(T, { nx: ntx, ny: nty, lx: ntx * PASSO_TINTA, ly: nty * PASSO_TINTA });
    vel = par(gl, nvx, nvy, gl.RG16F, gl.RG, MEIO, gl.LINEAR);
    pres = par(gl, nvx, nvy, gl.R16F, gl.RED, MEIO, gl.NEAREST);
    div = alvo(gl, nvx, nvy, gl.R16F, gl.RED, MEIO, gl.NEAREST);
    rot = alvo(gl, nvx, nvy, gl.R16F, gl.RED, MEIO, gl.NEAREST);
    tinta = par(gl, ntx, nty, gl.R16F, gl.RED, MEIO, gl.LINEAR);
    if (!vel.le.inteiro || !tinta.le.inteiro || !div.inteiro) return false;
    origem(V, passoVel);
    origem(T, PASSO_TINTA);
    V.oyAntes = V.oy;
    T.oyAntes = T.oy;
    suja = false;
    vidaAte = 0;
    riscos.length = 0;
    atualizaAmostra();
    return true;
  }

  /** A vista andou: y0 é o y da página no alto da tela desenhada. */
  function mover(novoY0) {
    y0 = novoY0;
    origem(V, passoVel);
    origem(T, PASSO_TINTA);
    if (!suja) { V.oyAntes = V.oy; T.oyAntes = T.oy; }
    atualizaAmostra();
  }

  /** Um trecho do caminho do cursor, em px da página: de (ax, ay) a (bx, by), com a velocidade do cursor (px/s). */
  function risco(ax, ay, bx, by, vx, vy) {
    if (riscos.length < 4) riscos.push([ax, ay, bx, by, vx, vy]);
  }

  /** Avança a simulação. Devolve true enquanto houver mancha viva. */
  function passo(tempo, dt) {
    if (riscos.length) vidaAte = tempo + SOBREVIDA;
    if (!riscos.length && !suja) return false;
    if (!riscos.length && tempo > vidaAte) { limpar(); V.oyAntes = V.oy; T.oyAntes = T.oy; return false; }
    suja = true;
    gl.disable(gl.BLEND);
    const pv = [1 / V.nx, 1 / V.ny];
    let p;

    // 1. a velocidade se leva
    p = progs.levaVel; usa(p, vel.escreve);
    liga(p, 'uVel', 0, vel.le.tex);
    gl.uniform2f(p.u.uTam, V.lx, V.ly);
    gl.uniform2f(p.u.uSalto, 0, (V.oy - V.oyAntes) / V.ly);
    gl.uniform2f(p.u.uPonto, pv[0], pv[1]);
    gl.uniform1f(p.u.uDt, dt);
    gl.uniform1f(p.u.uFica, Math.exp(-dt / VIDA_VEL));
    gl.uniform1f(p.u.uEspesso, 1 - Math.exp(-dt * ESPESSO));
    tela(); vel.troca();
    const saltoVel = (V.oy - V.oyAntes) / V.ly;
    V.oyAntes = V.oy;

    // 2. o cursor empurra
    if (riscos.length) {
      p = progs.empurra;
      gl.useProgram(p.p);
      gl.uniform2f(p.u.uTam, V.lx, V.ly);
      gl.uniform1f(p.u.uRaio, RAIO_VEL * tamanho);
      gl.uniform1f(p.u.uForca, 1 - Math.exp(-dt * PUXA));
      for (const [ax, ay, bx, by, vx, vy] of riscos) {
        const m = Math.hypot(vx, vy);
        if (m < 1) continue;
        usa(p, vel.escreve);
        liga(p, 'uVel', 0, vel.le.tex);
        gl.uniform2f(p.u.uA, ax + passoVel, ay - V.oy);
        gl.uniform2f(p.u.uB, bx + passoVel, by - V.oy);
        gl.uniform2f(p.u.uDir, vx / m, vy / m);
        gl.uniform1f(p.u.uAlvo, Math.min(m * ARRASTO, VEL_MAX));
        tela(); vel.troca();
      }
    }

    // 3. redemoinhos
    p = progs.rot; usa(p, rot);
    liga(p, 'uVel', 0, vel.le.tex);
    gl.uniform2f(p.u.uPonto, pv[0], pv[1]);
    tela();
    p = progs.vortice; usa(p, vel.escreve);
    liga(p, 'uVel', 0, vel.le.tex);
    liga(p, 'uRot', 1, rot.tex);
    gl.uniform2f(p.u.uPonto, pv[0], pv[1]);
    gl.uniform1f(p.u.uForca, VORTICE * dt);
    tela(); vel.troca();

    // 4. pressão: o líquido não comprime
    p = progs.div; usa(p, div);
    liga(p, 'uVel', 0, vel.le.tex);
    gl.uniform2f(p.u.uPonto, pv[0], pv[1]);
    tela();
    p = progs.pres;
    gl.useProgram(p.p);
    gl.uniform2f(p.u.uPonto, pv[0], pv[1]);
    for (let i = 0; i < JACOBI; i++) {
      usa(p, pres.escreve);
      liga(p, 'uPres', 0, pres.le.tex);
      liga(p, 'uDiv', 1, div.tex);
      // a pressão do quadro anterior serve de palpite (e acompanha a rolagem na primeira passada)
      gl.uniform1f(p.u.uGuarda, i === 0 ? 0.96 : 1);
      gl.uniform2f(p.u.uSalto, 0, i === 0 ? saltoVel : 0);
      tela(); pres.troca();
    }
    p = progs.projeta; usa(p, vel.escreve);
    liga(p, 'uVel', 0, vel.le.tex);
    liga(p, 'uPres', 1, pres.le.tex);
    gl.uniform2f(p.u.uPonto, pv[0], pv[1]);
    tela(); vel.troca();

    // 5. a tinta vai junto e some aos poucos
    p = progs.levaTinta; usa(p, tinta.escreve);
    liga(p, 'uTinta', 0, tinta.le.tex);
    liga(p, 'uVel', 1, vel.le.tex);
    gl.uniform2f(p.u.uTam, T.lx, T.ly);
    gl.uniform2f(p.u.uSalto, 0, (T.oy - T.oyAntes) / T.ly);
    gl.uniform4f(p.u.uParaVel, T.lx / V.lx, T.ly / V.ly, (passoVel - PASSO_TINTA) / V.lx, (T.oy - V.oy) / V.ly);
    gl.uniform1f(p.u.uDt, dt);
    gl.uniform1f(p.u.uFica, Math.exp(-dt / VIDA));
    gl.uniform1f(p.u.uSome, 0.05 * dt);
    tela(); tinta.troca();
    T.oyAntes = T.oy;

    // 6. o cursor pinga tinta ao longo do trecho que andou
    if (riscos.length) {
      p = progs.pinga; usa(p, tinta.le);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform2f(p.u.uTam, T.lx, T.ly);
      for (const [ax, ay, bx, by, vx, vy] of riscos) {
        const rapidez = Math.hypot(vx, vy);
        // o pincel não solta tinta por igual: a carga oscila de um trecho para o outro. No risco lento isso some na
        // média; no rápido, o rastro fino se parte em gotas quando seca.
        conta++;
        const pulso = 1 + GOTAS * Math.sin(conta * 2.4 + 3 * Math.sin(conta * 0.71));
        gl.uniform2f(p.u.uA, ax + PASSO_TINTA, ay - T.oy);
        gl.uniform2f(p.u.uB, bx + PASSO_TINTA, by - T.oy);
        gl.uniform1f(p.u.uQuanto, TAXA * dt * carga(rapidez) * pulso);
        gl.uniform1f(p.u.uCauda, cauda(rapidez) * tamanho);
        gl.uniform1f(p.u.uMacio, MACIO * tamanho);
        tela();
        // respingos: no gesto rápido, o pincel solta gotas pequenas ao lado do rastro, um pouco atrás da ponta
        const chance = Math.min(1, (rapidez - RESPINGO_DE) / 1300) * RESPINGOS * dt;
        if (rapidez > RESPINGO_DE && Math.random() < chance) {
          const dx = vx / rapidez, dy = vy / rapidez;
          const lado = (Math.random() < 0.5 ? -1 : 1) * (58 + Math.random() * 74), atras = 10 + Math.random() * 80;
          const gx = bx - dx * atras - dy * lado, gy = by - dy * atras + dx * lado;
          gl.uniform2f(p.u.uA, gx + PASSO_TINTA, gy - T.oy);
          gl.uniform2f(p.u.uB, gx + PASSO_TINTA + dx * 6, gy - T.oy + dy * 6);
          gl.uniform1f(p.u.uQuanto, 5 + Math.random() * 6);
          gl.uniform1f(p.u.uCauda, 6.5 + Math.random() * 5);
          gl.uniform1f(p.u.uMacio, 3);
          tela();
        }
      }
      gl.disable(gl.BLEND);
    }
    riscos.length = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    atualizaAmostra();
    return true;
  }

  return { medir, mover, risco, passo, limpar, amostra, get viva() { return suja; } };
}
