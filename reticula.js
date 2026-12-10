// A retícula da abertura (trecho de GLSL que entra no shader de composição da mesa).
// Pontos numa grade TRIANGULAR, girada 13°, nascem a partir do meio da tela. Cada ponto é uma gota borrada (uma
// gaussiana) e o que se vê é a soma delas cortada num limiar. Cada gota passa por três fases:
//   1. cresce redonda, sem tocar as vizinhas (pontos soltos);
//   2. estica na direção de um dos eixos da grade (73° da horizontal) e se funde com as vizinhas dessa direção:
//      faixas inclinadas;
//   3. volta a ser redonda, maior e mais forte: as faixas se fundem e sobram só os furos entre três pontos, que
//      encolhem até sumir.
//   uRet        0 → 1, o andamento (1 = a faixa de trás já tomou a tela)
//   uRetMeio    de onde a onda sai, em px
//   uRetPasso   distância entre pontos vizinhos, em px
//   uRetAlcance distância do meio até o canto mais longe, em px
export const RETICULA_GLSL = `
uniform float uRet, uRetPasso, uRetAlcance;
uniform vec2 uRetMeio;

float reticula(vec2 px) {
  vec2 p = px - uRetMeio;
  const float GIRO = 0.2269;                         // 13 graus
  vec2 a1 = uRetPasso * vec2(cos(GIRO), sin(GIRO));
  vec2 a2 = uRetPasso * vec2(cos(GIRO + 1.0472), sin(GIRO + 1.0472));
  float det = a1.x * a2.y - a1.y * a2.x;
  vec2 c0 = floor(vec2(p.x * a2.y - p.y * a2.x, a1.x * p.y - a1.y * p.x) / det);
  vec2 ao = a2 / uRetPasso, atr = vec2(-ao.y, ao.x); // ao longo e através das faixas
  float soma = 0.0;
  for (int j = -1; j <= 2; j++) {
    for (int i = -1; i <= 2; i++) {
      vec2 centro = (c0.x + float(i)) * a1 + (c0.y + float(j)) * a2;
      // a onda: o ponto do meio começa em uRet = 0; o do canto, em 0,27. Cada ponto leva 0,73 para as três fases.
      float q = clamp((uRet - 0.27 * length(centro) / uRetAlcance) / 0.73, 0.0, 1.0);
      float fim = smoothstep(0.54, 1.0, q);
      float forca = 1.8 * smoothstep(0.0, 0.3, q) + 2.6 * fim;
      float su = mix(mix(0.33, 0.57, smoothstep(0.24, 0.56, q)), 0.5, fim) * uRetPasso;
      float sv = mix(0.33, 0.5, fim) * uRetPasso;
      vec2 d = p - centro;
      float u = dot(d, ao) / su, v = dot(d, atr) / sv;
      soma += forca * exp(-(u * u + v * v));
    }
  }
  return soma;
}
`;
