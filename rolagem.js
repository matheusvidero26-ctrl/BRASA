// Rolagem. No computador, suave (Lenis), andando no relógio da página; no toque e com "movimento reduzido", a nativa
// do aparelho: o script nunca briga com o dedo.
import Lenis from 'lenis';
import { acordar } from './relogio.js';

export function criarRolagem() {
  const fino = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lenis = fino && !reduzido ? new Lenis({ lerp: 0.105, wheelMultiplier: 1, smoothWheel: true, syncTouch: false, autoRaf: false }) : null;
  return {
    suave: !!lenis,
    y: () => window.scrollY,
    /** Um passo do relógio (tempo em segundos). Devolve true enquanto a página ainda estiver andando. */
    passo(tempo) {
      if (!lenis) return false;
      lenis.raf(tempo * 1000);
      return lenis.isScrolling !== false;
    },
    travar() { lenis?.stop(); },
    soltar() { lenis?.start(); },
    /** Pula para um y, sem animação (arrasto da barra de rolagem). */
    pular(y) {
      acordar();
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
    },
    /** Vai até um elemento (ou um y), devagar. */
    ir(alvo) {
      acordar();
      if (lenis) lenis.scrollTo(alvo, { duration: 1.15, easing: (t) => 1 - (1 - t) ** 4 });
      else if (typeof alvo === 'number') window.scrollTo({ top: alvo, behavior: reduzido ? 'auto' : 'smooth' });
      else alvo.scrollIntoView({ behavior: reduzido ? 'auto' : 'smooth', block: 'start' });
    },
  };
}
