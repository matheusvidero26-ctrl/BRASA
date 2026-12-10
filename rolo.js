// Barra de rolagem própria, no computador: a nativa reservaria uma calha ao lado da mesa (que vai de borda a borda).
// É só o polegar: aparece enquanto a página rola ou com o mouse perto, some sozinho e dá para arrastar.
// No toque não existe: lá a barra do aparelho já flutua por cima da página.
export function rolo({ rolagem }) {
  if (!rolagem.suave) return null;
  const html = document.documentElement;
  const trilho = document.createElement('div');
  trilho.className = 'rolo';
  trilho.setAttribute('aria-hidden', 'true');
  const polegar = document.createElement('div');
  polegar.className = 'rolo__polegar';
  trilho.append(polegar);
  document.body.append(trilho);
  html.classList.add('tem-rolo'); // só agora a barra nativa some (styles/base.css)

  let some, arrasto = null;
  const medidas = () => {
    const tela = innerHeight, pagina = html.scrollHeight, pista = trilho.clientHeight;
    const alt = Math.max(44, (pista * tela) / pagina);
    return { tela, pagina, pista, alt, curso: pista - alt, fim: pagina - tela };
  };
  function atualizar() {
    const m = medidas();
    trilho.classList.toggle('is-nada', m.fim <= 2);
    polegar.style.height = `${m.alt}px`;
    polegar.style.transform = `translateY(${(m.curso * Math.min(1, scrollY / Math.max(1, m.fim))).toFixed(1)}px)`;
  }
  function mostrar() {
    trilho.classList.add('is-vista');
    clearTimeout(some);
    some = setTimeout(() => { if (!arrasto) trilho.classList.remove('is-vista'); }, 900);
  }
  addEventListener('scroll', () => { atualizar(); mostrar(); }, { passive: true });
  addEventListener('resize', atualizar);
  new ResizeObserver(atualizar).observe(document.body);

  polegar.addEventListener('pointerdown', (e) => {
    arrasto = { y: e.clientY, rol: scrollY };
    polegar.setPointerCapture(e.pointerId);
    trilho.classList.add('is-arrasto');
    e.preventDefault();
  });
  polegar.addEventListener('pointermove', (e) => {
    if (!arrasto) return;
    const m = medidas();
    rolagem.pular(arrasto.rol + ((e.clientY - arrasto.y) * m.fim) / Math.max(1, m.curso));
  });
  const solta = () => { arrasto = null; trilho.classList.remove('is-arrasto'); mostrar(); };
  polegar.addEventListener('pointerup', solta);
  polegar.addEventListener('pointercancel', solta);
  atualizar();
  return { atualizar };
}
