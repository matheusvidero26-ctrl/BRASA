// Prepara as fotos dos trabalhos e as fachadas dos depoimentos a partir das imagens da pasta bruto/ (ao lado deste
// arquivo): recorta na proporção que a página usa, reduz para as larguras dela e grava em WebP no public/casos/ do
// projeto, com os nomes que o site já procura.
// Rode da raiz do projeto (a pasta que tem o public/), depois de `npm install -D -E sharp@0.35.5`:
//   node <caminho deste arquivo> [nomes...]      (sem nomes, converte todas as que estiverem em bruto/)
// Os nomes são os slugs de src/config.js: <slug>.png é a foto do trabalho (deitada, 16:10) e <slug>-fachada.png é a
// fachada do cliente do depoimento (em pé, 4:5). Para trocar uma foto, ponha a sua em bruto/ com esse nome (png, jpg
// ou webp) e rode de novo.
import sharp from 'sharp';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, parse } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const BRUTO = join(AQUI, 'bruto');
const CASOS = join(process.cwd(), 'public', 'casos');
if (!existsSync(join(process.cwd(), 'public'))) {
  console.log('rode da raiz do projeto: a pasta public/ não está aqui');
  process.exit(1);
}
mkdirSync(CASOS, { recursive: true });
const Q = 80;

// a foto do trabalho: a grande (tela da TV e a janela da lista) e a miniatura da linha; a fachada: o cartão do
// depoimento. prop = largura/altura do recorte; o assunto fica no meio
const FORMATOS = {
  trabalho: [{ sufixo: '', largura: 1920, prop: 16 / 10 }, { sufixo: '-p', largura: 448, prop: 16 / 10 }],
  fachada: [{ sufixo: '', largura: 896, prop: 4 / 5 }],
};

const pedidos = process.argv.slice(2);
const fotos = readdirSync(BRUTO).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).map((f) => ({ arquivo: join(BRUTO, f), nome: parse(f).name }));
if (!fotos.length) console.log('a pasta bruto/ está vazia: ponha as fotos lá (ver bruto/LEIA.txt)');

for (const { arquivo, nome } of fotos) {
  if (pedidos.length && !pedidos.includes(nome)) continue;
  const tipo = nome.endsWith('-fachada') ? 'fachada' : 'trabalho';
  for (const { sufixo, largura, prop } of FORMATOS[tipo]) {
    const saida = join(CASOS, `${nome}${sufixo}.webp`);
    await sharp(arquivo)
      .resize({ width: largura, height: Math.round(largura / prop), fit: 'cover', position: 'centre' })
      .webp({ quality: Q, effort: 6 })
      .toFile(saida);
    console.log(`${nome}${sufixo}.webp`);
  }
}
