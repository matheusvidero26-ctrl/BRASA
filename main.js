// O CSS não entra por aqui: vem em <link> no index.html (importado pelo JS, a página apareceria crua).
window.__siteVivo = true; // avisa a trava do index.html que o JS subiu
import { CONFIG } from './config.js';
import { noRelogio, acordar } from './motion/relogio.js';
import { criarRolagem } from './motion/rolagem.js';
import { criarPonteiro } from './motion/ponteiro.js';
import { barra } from './motion/barra.js';
import { rolo } from './motion/rolo.js';
import { ajustarNome } from './motion/nome.js';
import { criarAbertura } from './motion/abertura.js';
import { servicos } from './motion/servicos.js';
import { criarMesa } from './gl/mesa.js';
import { manifesto } from './motion/manifesto.js';
import { entradas } from './motion/entrada.js';
import { pilha } from './motion/pilha.js';
import { acordeao } from './motion/acordeao.js';
import { trabalhos } from './motion/trabalhos.js';
import { estrela } from './logo.json'; // a estrela do logo: é ela que acende na tela da TV

const html = document.documentElement;
const rolagem = criarRolagem();
noRelogio((tempo) => rolagem.passo(tempo), 0);
const nav = barra({ rolagem });
rolo({ rolagem });
// as seções do meio: textos que acendem, células que entram, a pilha de depoimentos e o acordeão
manifesto();
entradas();
pilha();
acordeao();
const canais = servicos({ itens: CONFIG.servicos.itens });
const lista = trabalhos();

// as fontes dos textos que a mesa desenha (o nome gigante é acertado à tela pela tinta delas)
const fontes = () => Promise.all([...document.querySelectorAll('[data-tinta]')].map((el) => {
  const e = getComputedStyle(el);
  return document.fonts.load(`${e.fontStyle} ${e.fontWeight} 48px ${e.fontFamily}`, el.textContent);
})).catch(() => {});

// sem a mesa (sem WebGL2, movimento reduzido ou erro), a página fica inteira e estática, com os fundos do CSS
function semMesa(erro) {
  if (erro) console.warn('Sem a mesa (WebGL): a página fica estática.', erro);
  html.classList.remove('com-mesa', 'abrindo', 'abre-barra');
  rolagem.soltar();
  nav.atualizar();
}

// quando o tamanho da janela muda (no celular a altura muda sozinha quando a barra do navegador some; aí só a
// largura conta)
function aoMudarDeTamanho(fazer) {
  let espera, larguraAntes = innerWidth, alturaAntes = innerHeight;
  addEventListener('resize', () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (innerWidth === larguraAntes && !rolagem.suave && Math.abs(innerHeight - alturaAntes) < 160) return;
      larguraAntes = innerWidth; alturaAntes = innerHeight;
      fazer();
    }, 140);
  });
}

async function iniciar() {
  if (!window.__comMesa) {
    // sem WebGL2 ou com movimento reduzido: página estática, só com o nome acertado à tela
    nav.atualizar();
    await fontes();
    ajustarNome();
    aoMudarDeTamanho(ajustarNome);
    return;
  }
  // se o JS demorou e a trava do index.html já mostrou a página estática, a mesa entra agora, sem a abertura
  html.classList.add('com-mesa');
  const canvas = document.querySelector('.mesa');
  const ponteiro = criarPonteiro();
  noRelogio((tempo, dt) => ponteiro.passo(tempo, dt), 1);
  const mesa = criarMesa(canvas, {
    colada: !rolagem.suave, // no toque a rolagem é a nativa, que não espera o JS: a mesa anda colada à página
    rolagem: rolagem.y, ponteiro, acordar,
    projetos: CONFIG.projetos, estrela, fino: rolagem.suave, base: import.meta.env.BASE_URL,
  });
  canais.naTv(mesa.estante);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); semMesa(new Error('o contexto WebGL caiu')); });

  // a abertura espera pelas fontes e pelo aparelho do hero (o atlas baixa enquanto a estrela pulsa)
  await Promise.all([fontes(), mesa.carregarAparelhos()]);
  const medir = () => { ajustarNome(); mesa.medir(); nav.medir(); acordar(); };
  medir();
  lista.naMesa(mesa, medir, rolagem.suave); // a janela dos trabalhos só existe com mouse
  noRelogio((tempo, dt) => mesa.quadro(tempo, dt), 3);

  const abertura = criarAbertura({ mesa, rolagem, noRelogio });
  if (html.classList.contains('abrindo') && scrollY < innerHeight * 0.5) abertura.tocar();
  else abertura.pronta();
  nav.atualizar();

  aoMudarDeTamanho(medir);
  document.fonts.addEventListener?.('loadingdone', medir);

  window.__site = { mesa, rolagem, ponteiro, nome: ajustarNome }; // para os testes
}
iniciar().catch(semMesa);
