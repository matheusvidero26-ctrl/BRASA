// Um relógio só para a página: a rolagem suave anda primeiro e a mesa desenha depois, no mesmo quadro.
// Cada tarefa devolve true enquanto precisar de mais quadros; quando ninguém precisa, o relógio dorme (nenhum
// requestAnimationFrame rodando à toa) e acorda com acordar(): mouse, toque, roda, tecla, rolagem, tamanho.
const tarefas = [];
let rodando = false, antes = 0, parado = 0;

function quadro(agora) {
  const dt = Math.min(0.05, Math.max(0.001, (agora - antes) / 1000));
  antes = agora;
  let alguem = false;
  for (const t of tarefas) if (t.fn(agora / 1000, dt) === true) alguem = true;
  parado = alguem ? 0 : parado + 1;
  if (parado < 20) requestAnimationFrame(quadro);
  else rodando = false;
}

export function acordar() {
  parado = 0;
  if (rodando) return;
  rodando = true;
  antes = performance.now() - 16;
  requestAnimationFrame(quadro);
}

/** Põe uma tarefa no relógio. `ordem` menor roda antes no quadro. */
export function noRelogio(fn, ordem = 0) {
  tarefas.push({ fn, ordem });
  tarefas.sort((a, b) => a.ordem - b.ordem);
  acordar();
}

for (const tipo of ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'touchmove', 'keydown', 'scroll', 'resize', 'focus']) {
  addEventListener(tipo, acordar, { passive: true, capture: true });
}
document.addEventListener('visibilitychange', acordar);
