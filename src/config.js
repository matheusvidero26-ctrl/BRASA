// A marca e os textos do site. Trocar aqui vale para a página inteira: o vite.config.js põe estes valores nas
// seções, onde aparece {{caminho.da.chave}} (por exemplo {{marca.nome}}, {{rodape.redes.0.url}}).
export const CONFIG = {
  marca: {
    nome: 'BRASA',
    complemento: 'forge',
    completo: 'BRASA Forge',
    titulo: 'BRASA Forge · Sites, sistemas, apps, IA e branding',
    descricao: 'Estúdio digital que forja sites, sistemas, apps, SaaS, agentes de IA e marcas. Sua ideia, nossa tecnologia.',
  },
  // O adesivo do hero: o meio dele em frações da caixa da tinta do nome (x da esquerda, y do topo) e o giro
  adesivo: {
    ancora: 'a',
    giro: -8,
    ancoras: {
      a: [0.9, 0.8], // no pé do último "A"
      r: [0.4, 0.04], // no topo do "R"
    },
  },
  hero: {
    frase: 'Sua ideia entra fria e sai em brasa: sites, sistemas, apps, IA e marcas forjados para vender mais',
    aparelho: 'TV da BRASA Forge: trocar de canal',
  },
  aparelhos: {
    hero: 'tv',
    rodape: 'tv-retrato',
    servicos: 'tv',
  },
  servicos: {
    titulo: 'Escolha o canal',
    apoio: 'Cinco frentes, um time só. Toque num canal e fale com a gente.',
    itens: [
      { canal: 'Canal 1', nome: 'IA e automação', frase: 'Agentes de IA que atendem, qualificam e vendem por você.', prazo: 'atende 24h', mensagem: 'Oi, BRASA Forge! Quero falar sobre IA e automação.' },
      { canal: 'Canal 2', nome: 'Sites e sistemas', frase: 'Sites que convertem e sistemas que organizam a operação.', prazo: 'feito sob medida', mensagem: 'Oi, BRASA Forge! Quero falar sobre um site ou sistema.' },
      { canal: 'Canal 3', nome: 'Apps e SaaS', frase: 'Do MVP ao produto por assinatura, com login e pagamento.', prazo: 'do MVP à escala', mensagem: 'Oi, BRASA Forge! Quero falar sobre um app ou SaaS.' },
      { canal: 'Canal 4', nome: 'Branding e identidade visual', frase: 'Logo, cores, tipografia e o jeito da sua marca falar.', prazo: 'marca completa', mensagem: 'Oi, BRASA Forge! Quero falar sobre branding e identidade visual.' },
      { canal: 'Canal 5', nome: 'Social media', frase: 'Posts, carrosséis e Reels que fazem a marca ser lembrada.', prazo: 'todo mês', mensagem: 'Oi, BRASA Forge! Quero falar sobre social media.' },
    ],
  },
  // Projetos reais do estúdio, com os prints do portfólio (public/casos/<slug>.webp)
  projetos: [
    { nome: 'Onix Import', slug: 'onix', cor: '#1a1a1a', tipo: 'Site', ramo: 'Funilaria e pintura', ano: 2026, resultado: 'Carro em 3D, antes e depois dos serviços e orçamento direto pelo WhatsApp.', link: 'https://onix-imports-site.vercel.app/', linkTexto: 'Ver site' },
    { nome: 'AMA Veterinária', slug: 'ama', cor: '#c4944a', tipo: 'Site', ramo: 'Clínica veterinária', ano: 2026, resultado: 'Site ilustrado e cheio de carinho para cães e gatos, com serviços e agendamento.', link: 'https://ama-veterinaria.vercel.app/', linkTexto: 'Ver site' },
    { nome: 'CPN Guacá', slug: 'cpn', cor: '#4a2bb0', tipo: 'Site', ramo: 'Academia', ano: 2026, resultado: 'Natação, hidroginástica, pilates e musculação, com aula experimental a um clique.', link: 'https://cpn-site.vercel.app/', linkTexto: 'Ver site' },
    { nome: 'Igreja CEFEA', slug: 'cefeasite', cor: '#13265e', tipo: 'Site', ramo: 'Igreja', ano: 2026, resultado: 'Cultos ao vivo, horários, contagem para o próximo culto e como chegar.', link: 'https://cefea-site.vercel.app/', linkTexto: 'Ver site' },
    { nome: 'KAVIZ', slug: 'kaviz', cor: '#2a1206', tipo: 'E-commerce', ramo: 'Moda fitness · EUA', ano: 2026, resultado: 'Loja de moda fitness para o mercado gringo, com visual cinematográfico e checkout.', link: 'https://kaviz-forge-fitness.lovable.app', linkTexto: 'Ver site' },
    { nome: 'Coelho Motors', slug: 'coelho', cor: '#2a2108', tipo: 'Site', ramo: 'Concessionária', ano: 2026, resultado: 'Estoque, busca avançada, agendamento de visita e WhatsApp num site escuro e dourado.', link: 'https://coelhomotors.com', linkTexto: 'Ver site' },
    { nome: 'Dra. Kéli Nunes', slug: 'keli', cor: '#4a1d2c', tipo: 'Site', ramo: 'Estética facial', ano: 2026, resultado: 'Rosto em 3D que gira e mostra cada procedimento, com agendamento de avaliação.', link: 'https://site-dra-keli.vercel.app', linkTexto: 'Ver site' },
    { nome: 'Uno Óticas', slug: 'uno', cor: '#f06a2a', tipo: 'Site', ramo: 'Ótica · 6 lojas', ano: 2026, resultado: 'Óculos em 3D atravessando a tela e exame de vista gratuito a um clique.', link: 'https://uno-oticas-site.vercel.app', linkTexto: 'Ver site' },
    { nome: 'AKARI', slug: 'akari', cor: '#b8231c', tipo: 'Site', ramo: 'Restaurante japonês', ano: 2026, resultado: 'Tipografia gigante, cardápio, rodízio, reserva de mesa e delivery.', link: '', linkTexto: 'Ver site' },
    { nome: 'B&B Multimarcas', slug: 'bb', cor: '#1e1e1e', tipo: 'Site', ramo: 'Veículos de luxo', ano: 2026, resultado: 'Estoque, números da loja e WhatsApp sempre à mão para 3 lojas em SP.', link: 'https://avenida-auto-showcase.lovable.app', linkTexto: 'Ver site' },
    { nome: 'Mais Burguinho', slug: 'burguinho', cor: '#f2c200', tipo: 'Site', ramo: 'Hamburgueria', ano: 2026, resultado: 'Rodízio de mini burgers com valores, horários e reserva pelo WhatsApp.', link: 'https://imirim-mini-burger-rodizio.lovable.app', linkTexto: 'Ver site' },
    { nome: 'NAVINK', slug: 'navink', cor: '#2b0f4a', tipo: 'SaaS', ramo: 'Estúdios de tatuagem', ano: 2026, resultado: 'Agenda, clientes, orçamentos, financeiro e agente de atendimento. Em desenvolvimento.', link: '', linkTexto: 'Ver site' },
    { nome: 'App CEFEA', slug: 'cefea', cor: '#2b2210', tipo: 'App', ramo: 'Igreja', ano: 2026, resultado: 'App devocional com palavra do dia, Bíblia, oração e perfil.', link: '', linkTexto: 'Ver site' },
    { nome: 'Mercado Andorinha', slug: 'andorinha', cor: '#1f5fd8', tipo: 'App', ramo: 'Supermercado', ano: 2026, resultado: 'App de compras com ofertas, cashback, categorias e carrinho.', link: '', linkTexto: 'Ver site' },
    { nome: 'Não se Cale', slug: 'naosecale', cor: '#1a0b2a', tipo: 'Plataforma', ramo: 'Impacto social', ano: 2026, resultado: 'Plataforma de ajuda e denúncia segura, criada como proposta ao governo.', link: '', linkTexto: 'Ver site' },
  ],
  trabalhos: {
    titulo: 'Saiu da forja',
    apoio: 'Sites, apps e sistemas que já saíram daqui. Abra um projeto para ver.',
  },
  manifesto: {
    rotulo: 'O estúdio',
    frase: 'Toda ideia chega fria. Aqui ela vai pro fogo e sai pronta pra vender.',
    texto: 'Estratégia, design, código e IA no mesmo time. Nada de template: cada projeto é forjado em cima do problema real do seu negócio.',
    numeros: [
      { valor: '5', legenda: 'frentes: IA, sites, apps, marca e social' },
      { valor: '15', legenda: 'projetos no portfólio' },
      { valor: '24h', legenda: 'o seu agente de IA atendendo' },
    ],
  },
  processo: {
    titulo: 'Da primeira conversa ao projeto no ar',
    etapas: [
      { dia: 'Etapa 1', titulo: 'Conversa', texto: 'Entendemos o seu negócio, o seu cliente e o que precisa mudar. Sem custo.' },
      { dia: 'Etapa 2', titulo: 'Proposta', texto: 'Escopo, prazo e valor por escrito, antes de qualquer cobrança.' },
      { dia: 'Etapa 3', titulo: 'Forja', texto: 'Design e desenvolvimento com prévias para você aprovar no caminho.' },
      { dia: 'Etapa 4', titulo: 'No ar', texto: 'Publicamos, treinamos a sua equipe e seguimos dando suporte.' },
    ],
  },
  // A seção de depoimentos saiu do index.html até haver depoimentos reais (com autorização). Estes campos ficam só
  // para o build não quebrar se ela voltar.
  depoimentos: {
    titulo: 'Quem chamou, voltou.',
    linha: '',
    lista: [
      { frase: '', pessoa: '', negocio: '', marca: '', slug: 'cefea' },
      { frase: '', pessoa: '', negocio: '', marca: '', slug: 'cefea' },
      { frase: '', pessoa: '', negocio: '', marca: '', slug: 'cefea' },
    ],
    marcas: 'Alguns clientes',
  },
  duvidas: {
    titulo: 'Antes de chamar',
    lista: [
      { pergunta: 'Quanto custa?', resposta: 'Depende do tamanho e das funções. Depois da primeira conversa você recebe uma proposta com escopo e valor fechados, sem surpresa no meio do caminho.' },
      { pergunta: 'Em quanto tempo fica pronto?', resposta: 'Uma landing page sai em poucos dias; sites completos, sistemas e apps levam algumas semanas. O prazo exato vai na proposta.' },
      { pergunta: 'Vocês atendem fora de São Paulo e fora do Brasil?', resposta: 'Sim. O estúdio é de São Paulo e trabalha 100% online, com reuniões por vídeo e conversa pelo WhatsApp.' },
      { pergunta: 'O que um agente de IA faz na prática?', resposta: 'Conversa com os seus clientes no WhatsApp ou no site, tira dúvidas, agenda horários e passa para a equipe só o que precisa de um humano.' },
      { pergunta: 'Consigo mexer no site depois?', resposta: 'Sim. O projeto é seu: entregamos com painel fácil, treinamos a sua equipe e oferecemos suporte e manutenção.' },
    ],
  },
  rodape: {
    chamada: ['Bora', 'forjar'],
    aparelho: 'TV de bolso: trocar de canal',
    email: '',
    whatsapp: '5511961409885',
    mensagem: 'Oi, BRASA Forge! Quero tirar uma ideia do papel.',
    botao: 'Chamar no WhatsApp',
    redes: [
      { nome: 'Instagram', url: 'https://www.instagram.com/brasa.forge' },
    ],
    assinatura: ['BRASA Forge · São Paulo.', 'Todos os direitos reservados.'],
  },
};
