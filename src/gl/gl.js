// Ajudantes pequenos de WebGL2: programa, alvo de desenho (textura + framebuffer), par de alvos que se alternam e o
// triângulo de tela cheia. Sem biblioteca.

// vértice do triângulo de tela cheia: sem atributo nenhum, sai do número do vértice
export const VERT_TELA = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function compila(gl, tipo, fonte) {
  const s = gl.createShader(tipo);
  gl.shaderSource(s, fonte);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const erro = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`shader: ${erro}`);
  }
  return s;
}

/** Compila e liga um programa. `u` guarda o endereço de cada uniforme pelo nome. */
export function programa(gl, vert, frag) {
  const p = gl.createProgram();
  const v = compila(gl, gl.VERTEX_SHADER, vert);
  const f = compila(gl, gl.FRAGMENT_SHADER, frag);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`programa: ${gl.getProgramInfoLog(p)}`);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const nome = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
    u[nome] = gl.getUniformLocation(p, nome);
  }
  return { p, u };
}

/**
 * O mesmo, sem segurar a página: manda compilar e devolve na hora. `pronto()` diz se o programa já pode ser usado
 * (aí `u` está preenchido). Onde o navegador compila em paralelo, um shader grande não trava quadro nenhum; onde
 * não, a espera acontece na primeira chamada de `pronto()`.
 */
export function programaDepois(gl, vert, frag) {
  const paralelo = gl.getExtension('KHR_parallel_shader_compile');
  const p = gl.createProgram();
  const partes = [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].map(([tipo, fonte]) => {
    const s = gl.createShader(tipo);
    gl.shaderSource(s, fonte);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  const prog = { p, u: null };
  prog.pronto = () => {
    if (prog.u) return true;
    if (paralelo && !gl.getProgramParameter(p, paralelo.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const erro = partes.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p);
      throw new Error(`programa: ${erro}`);
    }
    for (const s of partes) gl.deleteShader(s);
    prog.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const nome = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
      prog.u[nome] = gl.getUniformLocation(p, nome);
    }
    return true;
  };
  return prog;
}

/** Textura com framebuffer, para desenhar nela. */
export function alvo(gl, larg, alt, interno, formato, tipo, filtro) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, interno, larg, alt, 0, formato, tipo, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const inteiro = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.viewport(0, 0, larg, alt);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, larg, alt, inteiro, solta() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
}

/** Dois alvos iguais: lê de um, escreve no outro, troca. */
export function par(gl, ...args) {
  let a = alvo(gl, ...args);
  let b = alvo(gl, ...args);
  return {
    get le() { return a; },
    get escreve() { return b; },
    troca() { const t = a; a = b; b = t; },
    solta() { a.solta(); b.solta(); },
  };
}

/** "#f01810" → [r, g, b] de 0 a 1 (sRGB, como o CSS mistura). */
export function hex(cor) {
  const c = cor.trim().replace('#', '');
  const n = parseInt(c.length === 3 ? c.replace(/./g, (x) => x + x) : c, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
