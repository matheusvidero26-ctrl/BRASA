import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONFIG } from './src/config.js';
// o logo em vetor (cópia de fonte/logo/logo.json): o símbolo da abertura e o logo da barra saem dele, direto no HTML
import LOGO from './src/logo.json' with { type: 'json' };

// a TV do logo numa cor só (cópia de fonte/logo/simbolo-mono.svg): entra no logo da barra como <svg> de verdade
const mono = readFileSync(resolve(import.meta.dirname, 'src/simbolo-mono.svg'), 'utf8');
const SIMBOLO = { viewBox: mono.match(/viewBox="([^"]+)"/)[1], d: mono.match(/<path[^>]*\sd="([^"]+)"/)[1] };

// Os aparelhos (src/config.js diz qual vai em cada lugar): do meta.json de cada um saem, já no HTML, a caixa dele em
// unidades do modelo (largura do corpo e altura com as antenas: o CSS faz o tamanho com elas) e o quadro de repouso
// recortado do atlas, que é o que aparece na página sem a mesa (sem WebGL2 ou com movimento reduzido).
const r4 = (n) => +n.toFixed(4);
const pct = (i, n) => `${n > 1 ? r4((i / (n - 1)) * 100) : 0}%`;
function aparelho(nome) {
  const meta = JSON.parse(readFileSync(resolve(import.meta.dirname, `public/aparelhos/${nome}/meta.json`), 'utf8'));
  const { min, max } = meta.caixa;
  const [tl, ta] = Array.isArray(meta.tile) ? meta.tile : [meta.tile, meta.tile];
  const folhas = meta.folhas ?? 1, porFolha = meta.linhas / folhas;
  const q = Math.round(meta.frente ?? (meta.quadros - 1) / 2);
  const coluna = q % meta.colunas, linha = Math.floor(q / meta.colunas), folha = Math.floor(linha / porFolha);
  const arquivo = folhas === 1 ? 'cor' : `cor-${folha}`;
  return {
    nome,
    largura: r4(max[0] - min[0]),
    altura: r4(max[2] - min[2]),
    quadro: `aspect-ratio: ${tl} / ${ta}; background-image: url(/aparelhos/${nome}/${arquivo}.webp); ` +
      `background-size: ${meta.colunas * 100}% ${porFolha * 100}%; background-position: ${pct(coluna, meta.colunas)} ${pct(linha - folha * porFolha, porFolha)}`,
  };
}

// o logo numa cor só, para a barra: as quatro letras e, por cima, a TV de uma cor só no lugar da TV do desenho
const MONO = { viewBox: LOGO.viewBox.join(' '), tvX: LOGO.tv.caixa[0], tvY: LOGO.tv.caixa[1] };

// tudo o que as seções podem pedir. Os meta.json são lidos a cada página servida: se o atlas for regerado com o
// servidor de pé, o HTML acompanha.
const dados = () => ({
  ...CONFIG,
  aparelhos: Object.fromEntries(Object.entries(CONFIG.aparelhos).map(([lugar, nome]) => [lugar, aparelho(nome)])),
  logo: { ...LOGO, mono: MONO },
  simbolo: SIMBOLO,
});

// Uma seção por arquivo: <!-- @secao hero --> no index.html vira o conteúdo de src/sections/hero.html.
const MARCA = /<!--\s*@secao\s+([\w-]+)\s*-->/g;
const inclui = (html) =>
  html.replace(MARCA, (_, nome) => inclui(readFileSync(resolve(import.meta.dirname, `src/sections/${nome}.html`), 'utf8')));

// Os textos da marca moram em src/config.js: {{rodape.email}} vira o valor de CONFIG.rodape.email, já no HTML
// (a página sai estática, com o texto de verdade, sem depender do JS). {{chave|url}} codifica para um endereço.
// {{logo.…}} lê do src/logo.json, {{simbolo.…}} do src/simbolo-mono.svg e {{aparelhos.hero.…}} do meta.json do
// aparelho que o config.js pôs no hero.
const DADO = /\{\{\s*([\w.]+)\s*(?:\|\s*(\w+)\s*)?\}\}/g;
const escapa = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const preenche = (html, DADOS = dados()) =>
  html.replace(DADO, (_, caminho, filtro) => {
    const valor = caminho.split('.').reduce((o, k) => o?.[k], DADOS);
    if (valor == null) throw new Error(`src/config.js (ou src/logo.json, ou o meta.json do aparelho) não tem "${caminho}"`);
    return filtro === 'url' ? encodeURIComponent(String(valor)) : escapa(String(valor));
  });

const secoes = () => ({
  name: 'secoes',
  transformIndexHtml: { order: 'pre', handler: (html) => preenche(inclui(html)) },
  handleHotUpdate({ file, server }) {
    if (file.includes('/src/sections/') && file.endsWith('.html')) server.ws.send({ type: 'full-reload' });
  },
});

export default defineConfig({
  plugins: [secoes()],
  // base relativa: o dist/ abre em qualquer pasta da hospedagem, não só na raiz do domínio
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
