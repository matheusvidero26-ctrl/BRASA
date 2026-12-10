// O ponteiro: onde o cursor (ou o dedo) está na TELA. A mesa lê x e y a cada quadro para riscar a mancha.
// A posição segue o cursor com um nada de atraso (uma mola sem ricochete, de ATRASO segundos): os saltos do mouse
// viram um caminho contínuo e o risco ainda anda um instante depois de o cursor parar. bruto.x e bruto.y são a
// posição sem atraso (o aparelho usa).
// No toque, o ponteiro é o dedo; quando ele solta, a posição ainda vale por um instante, para a rolagem com embalo
// continuar riscando a página.
const ATRASO = 0.035; // s
const DEPOIS_DO_TOQUE = 1.3; // s

export function criarPonteiro() {
  const p = { x: 0, y: 0, ativo: false, tipo: 'mouse', bruto: { x: 0, y: 0 } };
  let alvoX = 0, alvoY = 0, soltou = -1, tocando = false, relogio = 0;

  const chega = (x, y, tipo) => {
    alvoX = p.bruto.x = x; alvoY = p.bruto.y = y;
    if (!p.ativo || p.tipo !== tipo) { p.x = x; p.y = y; }
    p.ativo = true;
    p.tipo = tipo;
  };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') chega(e.clientX, e.clientY, 'mouse'); }, { passive: true });
  addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') chega(e.clientX, e.clientY, 'mouse'); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { if (p.tipo === 'mouse') p.ativo = false; });
  addEventListener('blur', () => { if (p.tipo === 'mouse') p.ativo = false; });

  const dedo = (e) => {
    const t = e.touches[0];
    if (!t) return;
    tocando = true;
    soltou = -1;
    chega(t.clientX, t.clientY, 'toque');
  };
  addEventListener('touchstart', (e) => { p.ativo = false; dedo(e); }, { passive: true });
  addEventListener('touchmove', dedo, { passive: true });
  const solta = (e) => { if (!e.touches.length) { tocando = false; soltou = relogio; } };
  addEventListener('touchend', solta, { passive: true });
  addEventListener('touchcancel', solta, { passive: true });

  /** Um passo do relógio. Devolve true enquanto a posição ainda estiver chegando no alvo. */
  p.passo = (tempo, dt) => {
    relogio = tempo;
    if (!p.ativo) return false;
    if (p.tipo === 'toque' && !tocando && soltou >= 0 && tempo - soltou > DEPOIS_DO_TOQUE) { p.ativo = false; return false; }
    const k = 1 - Math.exp(-dt / ATRASO);
    p.x += (alvoX - p.x) * k;
    p.y += (alvoY - p.y) * k;
    const falta = Math.abs(alvoX - p.x) + Math.abs(alvoY - p.y);
    if (falta < 0.05) { p.x = alvoX; p.y = alvoY; }
    return falta >= 0.05 || (p.tipo === 'toque' && !tocando);
  };
  return p;
}
