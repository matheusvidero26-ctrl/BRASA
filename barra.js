// A barra e as âncoras.
// 1. A barra troca de cor sozinha por mix-blend-mode: difference, que só dá certo sobre o par marca/preto (o hero e
//    o rodapé). Sobre as faixas de papel ela passa a tinta, sem mistura: aqui se marca, em data-sobre, que faixa
//    está debaixo da linha das pílulas ("emenda" = a linha atravessando do papel para o rodapé).
// 2. Todo link para uma âncora da página rola até ela devagar.
// 3. O fundo do <html> (o que aparece quando a página estica além do fim, no celular) acompanha a faixa que está no
//    meio da tela, e data-faixa no <html> diz qual é (a barra de rolagem própria troca de cor por ele).
const FUNDOS = { hero: 'var(--marca)', conteudo: 'var(--papel)', rodape: 'var(--tinta)' };

export function barra({ rolagem }) {
  const html = document.documentElement;
  const el = document.querySelector('.barra');
  let faixas = [], linha = [20, 58], estado = '', fundo = '';

  function medir() {
    faixas = [...document.querySelectorAll('[data-faixa]')].map((f) => {
      const r = f.getBoundingClientRect();
      return { tipo: f.dataset.faixa, y0: r.top + scrollY, y1: r.bottom + scrollY };
    });
    const item = el?.querySelector('.barra__nav a')?.getBoundingClientRect();
    if (item) linha = [item.top, item.bottom];
    atualizar();
  }

  function atualizar() {
    const y = scrollY;
    const debaixo = new Set(faixas.filter((f) => f.y1 > y + linha[0] && f.y0 < y + linha[1]).map((f) => f.tipo));
    // o destaque (manifesto) conta como papel: dentro da mancha o fundo é creme e a mistura daria ciano
    const papel = debaixo.has('conteudo') || debaixo.has('destaque');
    const novo = papel ? (debaixo.has('rodape') ? 'emenda' : 'conteudo') : debaixo.has('rodape') && debaixo.size === 1 ? 'rodape' : 'hero';
    if (el && novo !== estado) { estado = novo; el.dataset.sobre = novo; }
    if (!html.classList.contains('abrindo')) {
      const meio = y + innerHeight / 2;
      const tipo = (faixas.find((f) => f.y0 <= meio && f.y1 > meio) ?? faixas[y > 0 ? faixas.length - 1 : 0])?.tipo;
      const cor = FUNDOS[tipo] ?? FUNDOS.hero;
      if (cor !== fundo) { fundo = cor; html.style.backgroundColor = cor; html.dataset.faixa = tipo ?? 'hero'; }
    }
  }

  addEventListener('scroll', atualizar, { passive: true });
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const alvo = a.getAttribute('href') === '#topo' ? document.body : document.getElementById(a.getAttribute('href').slice(1));
    if (!alvo) return;
    e.preventDefault();
    rolagem.ir(alvo === document.body ? 0 : alvo);
    // o foco acompanha, para quem navega pelo teclado continuar dali
    if (alvo !== document.body) { alvo.setAttribute('tabindex', '-1'); alvo.focus({ preventScroll: true }); }
  });
  medir();
  return { medir, atualizar };
}
