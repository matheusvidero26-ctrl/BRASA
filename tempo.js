// Animação por tempo, sem biblioteca: curvas públicas e um ajudante que diz em que ponto (0 a 1) de um trecho o
// tempo está.
export const curvas = {
  linear: (t) => t,
  saiCubica: (t) => 1 - (1 - t) ** 3,
  saiQuartica: (t) => 1 - (1 - t) ** 4,
  vaiVoltaSeno: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

/** Quanto do trecho [de, de + dur] já passou no instante t, de 0 a 1, com a curva. */
export function trecho(t, de, dur, curva = curvas.linear) {
  return curva(Math.min(1, Math.max(0, (t - de) / dur)));
}
