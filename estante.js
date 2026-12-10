// A estante: os aparelhos da página. Cada [data-aparelho] do HTML é a caixa de um (o objeto de frente, corpo e
// antenas, no lugar e no tamanho que o CSS quis) e `data-modelo` é a pasta do atlas dele em public/aparelhos/.
// Aqui mora o que é da página e não do flipbook (gl/aparelho.js):
//   · a carga: os atlas dos aparelhos marcados com data-cedo baixam já (a abertura espera por eles); os outros, só
//     quando a página chega perto. As texturas sobem um pedaço por quadro. Enquanto um aparelho não chegou, nada
//     aparece no lugar dele; quando chega no meio da página, entra em mosaico;
//   · o pouso: o desenho senta na caixa pelo meio da base, no tamanho em que uma unidade do modelo vale o que a
//     caixa manda;
//   · o mouse: a varredura segue o X do cursor por uma mola curta (passa um pouco e volta); sem cursor, no toque,
//     varre sozinha, devagar, e segue o dedo. Em cima da silhueta o cursor vira mão e a tela acende um pouco; o
//     clique solta a onda a partir do ponto clicado e troca o canal;
//   · a tela viva (gl/tela.js), uma só para todos; o lugar que pediu tela própria (telaPropria) leva a dele.
import { carregarAtlas, criarModelo, criarAparelho, prepararAparelhos } from './aparelho.js';
import { criarTela } from './tela.js';
import { criarMola } from '../motion/mola.js';

const ALCANCE = 0.9; // o cursor de ponta a ponta da tela leva a varredura a ±0,9: sobra folga para a mola passar
const SOZINHA = [0.6, 0.55]; // sem cursor: até onde vai e a que velocidade (rad/s) o vaivém
const ONDA = 1.2; // duração da onda do clique, s
const ENTRADA = 0.6; // duração do mosaico de quem chega com a página já aberta, s
const ACENDE = 0.12; // a tela leva isto para acender no hover, s
const PERTO = '160% 0px'; // a que distância da tela um aparelho começa a baixar
const INTERATIVO = 'a, button:not(.aparelho), input, select, textarea, summary, label, [role="button"]';

/**
 * `vista` e `cores` são os da mesa (a vista: px do canvas por px de CSS e o y da página no alto do canvas; as cores:
 * os papéis do tema); `projetos` e `estrela` alimentam a tela viva; `fino` = há mouse; `base` = a raiz dos arquivos
 * públicos; `acordar()` põe o relógio da página para rodar.
 */
export function criarEstante(gl, { vista, cores, ponteiro, rolagem, projetos, estrela, fino, base, acordar }) {
  prepararAparelhos(gl);
  const html = document.documentElement;
  const lugares = new Map();
  const modelos = new Map();
  const mola = criarMola({ amortece: 0.58, frequencia: 12 });
  // o que os testes (e, mais tarde, uma seção) podem fixar: a varredura, em vez de seguir o cursor, e a flutuação
  const cena = { varredura: null, flutua: true };
  let tela = null, visivel = false, livre = true, corDaTela = '';
  const fabricas = new Map(); // lugar → fábrica da tela própria dele

  for (const el of document.querySelectorAll('[data-aparelho]')) {
    lugares.set(el.dataset.aparelho, {
      el, nome: el.dataset.modelo, giro: Number(el.dataset.giro) || 0, cedo: el.hasAttribute('data-cedo'),
      mod: null, tela: null, naTela: false, caixa: null, anim: { transicao: 1, escala: 1 }, entrada: -1, aceso: 0, sobre: false, foco: false, onda: null,
    });
  }

  const emHex = (rgb) => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
  const coresDaTela = () => ({ tinta: emHex(cores.tinta), marca: emHex(cores.marca), claro: emHex(cores.claro) });

  // um modelo por pasta: baixa, decodifica e sobe as texturas, um pedaço por quadro
  function modeloDe(nome) {
    if (!modelos.has(nome)) {
      modelos.set(nome, carregarAtlas(`${base}aparelhos/${nome}/`).then((atlas) => {
        const modelo = criarModelo(gl, atlas);
        return new Promise((feito, falhou) => {
          const anda = () => {
            try { if (modelo.subir()) feito(modelo); else requestAnimationFrame(anda); } catch (erro) { falhou(erro); }
          };
          requestAnimationFrame(anda);
        });
      }));
    }
    return modelos.get(nome);
  }

  async function montar(l, entrando) {
    if (l.mod || l.pedido) return;
    l.pedido = true;
    try {
      const modelo = await modeloDe(l.nome);
      if (!corDaTela) corDaTela = JSON.stringify(coresDaTela());
      const fabrica = fabricas.get(l.el.dataset.aparelho);
      if (fabrica) l.tela = fabrica(gl, { cores: coresDaTela, aspecto: modelo.tela.aspecto });
      else l.tela = tela ??= criarTela(gl, { projetos, estrela, cores: coresDaTela, aspecto: modelo.tela.aspecto });
      await l.tela.fontes;
      l.mod = criarAparelho(gl, { modelo, giro: l.giro, tela: l.tela });
      // a altura do corpo (sem as antenas), medida no atlas, corrige o valor de reserva do CSS da seção
      l.el.closest('[data-faixa]')?.style.setProperty('--ap-corpo', modelo.apoio.corpo.toFixed(4));
      if (entrando) { l.anim.transicao = 0; l.entrada = 0; }
      medirUm(l);
      acordar();
    } catch (erro) {
      console.warn(`Aparelho "${l.nome}" não carregou: o lugar dele fica vazio.`, erro);
    }
  }

  /** Baixa os aparelhos da primeira tela (data-cedo) e põe os outros para baixar quando a página chegar perto. */
  function carregar() {
    const cedo = [], depois = [];
    for (const l of lugares.values()) (l.cedo ? cedo : depois).push(l);
    if (depois.length) {
      const olho = new IntersectionObserver((entradas) => {
        for (const e of entradas) {
          if (!e.isIntersecting) continue;
          olho.unobserve(e.target);
          montar(depois.find((l) => l.el === e.target), true);
        }
      }, { rootMargin: PERTO });
      for (const l of depois) olho.observe(l.el);
    }
    return Promise.all(cedo.map((l) => montar(l, false)));
  }

  function medirUm(l) {
    const r = l.el.getBoundingClientRect();
    l.caixa = { x: r.left + scrollX, y: r.top + scrollY, larg: r.width, alt: r.height };
  }
  /** Mede as caixas (chamar a cada mudança de tamanho, depois do CSS assentar). */
  function medir() {
    for (const l of lugares.values()) medirUm(l);
    const agora = JSON.stringify(coresDaTela());
    if (corDaTela && agora !== corDaTela) {
      corDaTela = agora;
      for (const t of new Set([...lugares.values()].map((l) => l.tela))) t?.pintar();
    }
  }

  // Onde o plano de um aparelho fica na página: o meio da base do objeto (o pouso, medido no atlas) cai no meio da
  // base da caixa, e uma unidade do modelo vale largura da caixa ÷ largura do objeto.
  const plano = { cx: 0, cy: 0, alt: 0, ex: 0, ey: 0 };
  function pousar(l) {
    const m = l.mod.modelo, a = m.apoio, c = l.caixa;
    const alt = (c.larg / m.caixa[0] / a.porUnidade) * l.anim.escala, larg = alt * m.forma;
    plano.alt = alt;
    plano.cx = c.x + c.larg / 2 - (a.u - 0.5) * larg;
    plano.cy = c.y + c.alt - (0.5 - a.v) * alt;
    plano.ex = c.x + c.larg / 2; // gira em volta do meio da caixa
    plano.ey = c.y + c.alt / 2;
    return plano;
  }

  // qual aparelho está sob um ponto da tela (px do visitante), e em que ponto do tile
  function sob(x, y) {
    const px = x * vista.dpr, py = (y + rolagem() - vista.y0) * vista.dpr;
    for (const l of lugares.values()) {
      if (!l.mod || l.anim.transicao < 1) continue;
      const p = l.mod.ponto(px, py);
      if (p) return { l, p };
    }
    return null;
  }
  function apontar(x, y) {
    const achado = livre ? sob(x, y)?.l : null;
    let algum = false;
    for (const l of lugares.values()) { l.sobre = l === achado; algum ||= l.sobre; }
    html.classList.toggle('no-aparelho', algum);
  }
  // o clique (ou Enter no botão): a onda sai do ponto clicado (pelo teclado, do meio da tela do aparelho) e o canal troca
  function acionar(l, p) {
    if (!l.mod || l.anim.transicao < 1) return;
    const [x, z] = l.mod.noObjeto(p);
    l.onda = { x, z, andamento: 0, forca: 1 };
    l.tela?.trocar();
    acordar();
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    livre = !(e.target instanceof Element && e.target.closest(INTERATIVO));
    apontar(e.clientX, e.clientY);
  }, { passive: true });
  html.addEventListener('mouseleave', () => { for (const l of lugares.values()) l.sobre = false; html.classList.remove('no-aparelho'); });
  addEventListener('click', (e) => {
    const alvo = e.target instanceof Element ? e.target : null;
    const botao = alvo?.closest('.aparelho');
    if (botao) { for (const l of lugares.values()) if (l.el === botao) acionar(l, null); return; } // pelo teclado
    if (alvo?.closest(INTERATIVO)) return;
    const s = sob(e.clientX, e.clientY);
    if (s) acionar(s.l, s.p);
  });
  for (const l of lugares.values()) {
    l.el.addEventListener('focus', () => { l.foco = l.el.matches(':focus-visible'); acordar(); });
    l.el.addEventListener('blur', () => { l.foco = false; acordar(); });
  }

  /**
   * Um passo, antes do desenho: a mola da varredura, a tela, as ondas e o acende-apaga do hover.
   * Devolve true enquanto houver animação que pede quadros seguidos (a flutuação não conta: essa é a mesa que dosa).
   */
  function passo(tempo, dt) {
    if (!visivel) return false;
    let animando = false;
    // a varredura
    if (cena.varredura != null) {
      mola.valor = cena.varredura;
      mola.velocidade = 0;
    } else {
      let alvo;
      if (ponteiro.ativo && (fino ? ponteiro.tipo === 'mouse' : true)) alvo = Math.min(1, Math.max(-1, (ponteiro.bruto.x / vista.larg) * 2 - 1)) * ALCANCE;
      else alvo = fino ? 0 : SOZINHA[0] * Math.sin(tempo * SOZINHA[1]);
      if (mola.passo(alvo, dt)) animando = true;
    }
    if (tela?.passo(dt, true)) animando = true;
    for (const l of lugares.values()) if (l.tela && l.tela !== tela && l.tela.passo(dt, l.naTela)) animando = true;
    // com o cursor parado, o aparelho pode sair de baixo dele (ou entrar): confere de novo
    if (fino && ponteiro.ativo && ponteiro.tipo === 'mouse') apontar(ponteiro.bruto.x, ponteiro.bruto.y);
    for (const l of lugares.values()) {
      if (!l.mod) continue;
      if (l.entrada >= 0) {
        l.entrada += dt;
        l.anim.transicao = Math.min(1, l.entrada / ENTRADA);
        if (l.anim.transicao >= 1) l.entrada = -1;
        animando = true;
      }
      if (l.onda) {
        l.onda.andamento += dt / ONDA;
        if (l.onda.andamento >= 1) l.onda = null;
        animando = true;
      }
      const alvo = l.sobre || l.foco ? 1 : 0;
      if (l.aceso !== alvo) {
        l.aceso += (alvo - l.aceso) * (1 - Math.exp(-dt / ACENDE));
        if (Math.abs(alvo - l.aceso) < 0.004) l.aceso = alvo;
        animando = true;
      }
    }
    return animando;
  }

  /** Desenha os aparelhos que estão na tela. Devolve true se há algum (é ele que mantém a flutuação rodando). */
  function desenhar(tempo) {
    const { dpr, y0 } = vista;
    let algum = false;
    for (const l of lugares.values()) {
      if (!l.mod || !l.caixa) continue;
      // está na tela? Vale a caixa do objeto (não o plano, que tem margem em volta), girada, com uma folga para a
      // flutuação e o balanço
      const giro = Math.abs(l.giro) * (Math.PI / 180) + 0.05, c = l.caixa;
      const meia = (c.larg / 2) * Math.sin(giro) + (c.alt / 2) * Math.cos(giro) + c.alt * 0.03, meio = c.y + c.alt / 2 - y0;
      l.naTela = !(meio - meia > vista.alt || meio + meia < 0);
      if (!l.naTela) continue;
      algum = true; // mesmo ainda invisível (a entrada em mosaico só anda com ele na tela)
      const p = pousar(l);
      const cy = p.cy - y0;
      if (l.anim.transicao <= 0) continue;
      // a tela liga quando o primeiro aparelho fica inteiro
      if (l.anim.transicao >= 1 && l.tela.fase === 'apagada') l.tela.ligar();
      l.mod.desenhar({
        centro: [p.cx * dpr, cy * dpr], altura: p.alt * dpr, eixo: [p.ex * dpr, (p.ey - y0) * dpr],
        varredura: mola.valor, transicao: l.anim.transicao, tempo: cena.flutua ? tempo : null,
        tema: cores.marca, onda: l.onda, aceso: l.aceso,
      });
    }
    visivel = algum;
    return algum;
  }

  /** Dá ao lugar `nome` uma tela só dele: `fabrica(gl, { cores, aspecto })` devolve uma com a mesma cara de gl/tela.js. */
  const telaPropria = (nome, fabrica) => fabricas.set(nome, fabrica);

  return {
    lugares, cena, carregar, medir, passo, desenhar, telaPropria,
    get tela() { return tela; },
    get varredura() { return mola.valor; },
  };
}
