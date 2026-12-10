// Trabalhos: cada linha abre e fecha a si mesma (uma aberta por vez, estado em aria-expanded; a altura abre no CSS).
// Com a mesa e mouse, passar sobre uma linha (ou focar nela) abre a janela da mancha na foto do projeto
// (gl/mesa.js); no toque não há janela, valem as miniaturas e o abrir e fechar.
export function trabalhos() {
  const secao = document.querySelector('.trabalhos');
  if (!secao) return { naMesa() {} };
  const itens = [...secao.querySelectorAll('.trabalho')];
  const botoes = itens.map((item) => item.querySelector('.trabalhos__linha'));
  let mesa = null, aoMudarAltura = null, ativo = null, espera;

  // foto que não existe (ainda não gerada): some a imagem e fica a cor chapada do projeto
  for (const img of secao.querySelectorAll('img')) {
    const tira = () => img.remove();
    if (img.complete && !img.naturalWidth && img.src) tira();
    else img.addEventListener('error', tira, { once: true });
  }

  for (const [i, botao] of botoes.entries()) {
    botao.addEventListener('click', () => {
      const abrir = botao.getAttribute('aria-expanded') !== 'true';
      mesa?.acordarPor(400); // os fios no canvas acompanham a altura que muda
      for (const [k, outro] of botoes.entries()) {
        const sim = k === i && abrir;
        itens[k].classList.toggle('is-aberta', sim);
        outro.setAttribute('aria-expanded', String(sim));
      }
    });
    botao.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') ativar(botao, true); });
    botao.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && ativo === botao && !botao.matches(':focus-visible')) ativar(null); });
    botao.addEventListener('focus', () => { if (botao.matches(':focus-visible')) ativar(botao, false); });
    botao.addEventListener('blur', () => { if (ativo === botao) ativar(null); });
  }

  // a linha ativa: nome em diferença e, com a mesa, fundo claro e janela pintados no canvas
  function ativar(botao, comFoto) {
    ativo?.classList.remove('is-ativa');
    ativo = botao;
    botao?.classList.add('is-ativa');
    mesa?.janela(botao ? +botao.dataset.i : -1, botao, comFoto);
  }

  // abrir ou fechar muda a altura da página: as faixas da mesa são medidas de novo no fim da transição
  secao.addEventListener('transitionend', (e) => {
    if (e.propertyName !== 'grid-template-rows' || !e.target.classList.contains('trabalhos__painel')) return;
    clearTimeout(espera); // fechar uma e abrir outra dá duas transições: uma medida só
    espera = setTimeout(() => aoMudarAltura?.(), 40);
  });

  return {
    /** Liga a lista à mesa (só com mouse); `medir` remede a página quando uma linha abre ou fecha. */
    naMesa(m, medir, comMouse) {
      aoMudarAltura = medir;
      if (!comMouse) return;
      mesa = m;
      secao.classList.add('tem-janela');
    },
  };
}
