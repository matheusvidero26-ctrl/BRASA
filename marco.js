// Marco de rolagem: chama `fazer` uma vez, quando o alto do elemento passa de `linha` (fração da altura da tela, de
// cima). Se a página já abriu com o elemento acima da tela (âncora, recarga no meio), vale também.
export function noMarco(el, linha, fazer) {
  if (!el) return;
  const io = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (e.isIntersecting || e.boundingClientRect.bottom < 0) { io.disconnect(); fazer(); }
    }
  }, { rootMargin: `0px 0px -${Math.round((1 - linha) * 100)}% 0px` });
  io.observe(el);
}
