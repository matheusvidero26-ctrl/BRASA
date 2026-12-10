// Acordeão das dúvidas: uma resposta aberta por vez. O botão diz o estado em aria-expanded; a altura abre no CSS.
export function acordeao() {
  const itens = [...document.querySelectorAll('.duvida')];
  for (const item of itens) {
    const botao = item.querySelector('.duvida__botao');
    botao.addEventListener('click', () => {
      const abrir = botao.getAttribute('aria-expanded') !== 'true';
      for (const outro of itens) {
        const sim = outro === item && abrir;
        outro.classList.toggle('is-aberta', sim);
        outro.querySelector('.duvida__botao').setAttribute('aria-expanded', String(sim));
      }
    });
  }
}
