// Mola: um valor que persegue um alvo com embalo (passa um pouco e volta). A conta é a solução exata da mola
// amortecida para um alvo parado durante o passo, então não desanda com quadro longo nem depende da taxa da tela.
//   amortece    0 a 1: quanto ela freia (0,5 passa uns 16% do alvo; 1 chega sem passar)
//   frequencia  rad/s: quão depressa ela responde
export function criarMola({ amortece = 0.55, frequencia = 10, valor = 0 } = {}) {
  const m = { valor, velocidade: 0, parada: true };
  const wd = frequencia * Math.sqrt(1 - amortece * amortece), queda = amortece * frequencia;
  /** Anda `dt` segundos na direção de `alvo`. Devolve true enquanto ainda estiver se mexendo. */
  m.passo = (alvo, dt) => {
    const a = m.valor - alvo, b = (m.velocidade + queda * a) / wd;
    const e = Math.exp(-queda * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt);
    m.valor = alvo + e * (a * c + b * s);
    m.velocidade = e * ((b * wd - queda * a) * c - (a * wd + queda * b) * s);
    m.parada = Math.abs(m.valor - alvo) < 2e-4 && Math.abs(m.velocidade) < 2e-3;
    if (m.parada) { m.valor = alvo; m.velocidade = 0; }
    return !m.parada;
  };
  return m;
}
