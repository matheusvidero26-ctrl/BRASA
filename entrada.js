// Entradas por marco: cada [data-entra] ganha is-vista quando o alto dele passa de 85% da tela; o CSS da seção diz
// o que aparece e com que defasagem.
import { noMarco } from './marco.js';

export function entradas() {
  for (const el of document.querySelectorAll('[data-entra]')) noMarco(el, 0.85, () => el.classList.add('is-vista'));
}
