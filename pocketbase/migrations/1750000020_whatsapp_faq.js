/// Migração 1750000020 — coleções do módulo WhatsApp (integração Evolution API)
/// e do chat de dúvidas (faq). Roda depois de 1750000012.
///
/// Coleções criadas:
///   • whatsapp_conversas — um registro por número de telefone. Guarda vínculo
///     com chamado (texto, ex.: "CH-1042"), estado de resolução, notas internas,
///     contagem de não lidas e se o modo é real (Evolution) ou demo.
///   • whatsapp_mensagens — cada mensagem de uma conversa (cliente/atendente).
///   • faq — base de conhecimento do chat de dúvidas (público e interno),
///     com categorias "geral" e "plataforma" e seed idempotente de 14 FAQs.
///
/// Regras de API: null em tudo (acesso só via superuser/pb_hooks), exceto
/// `faq` que tem list/view públicos somente-leitura (usado pelo chat).
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // whatsapp_conversas
    // ------------------------------------------------------------------
    const colConversas = new Collection({
      name: 'whatsapp_conversas',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'telefone', type: 'text', required: true },
        { name: 'contato', type: 'text', required: false },
        { name: 'chamadoNumero', type: 'text', required: false },
        { name: 'resolvida', type: 'bool', required: false },
        { name: 'notas', type: 'text', required: false },
        { name: 'naoLidas', type: 'number', required: false, onlyInt: true },
        { name: 'modo', type: 'text', required: false },
        { name: 'ultimaMensagemISO', type: 'text', required: false },
      ],
      indexes: [],
    })
    app.save(colConversas)

    // ------------------------------------------------------------------
    // whatsapp_mensagens
    // ------------------------------------------------------------------
    const colMensagens = new Collection({
      name: 'whatsapp_mensagens',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'conversaId', type: 'text', required: true },
        { name: 'autor', type: 'text', required: true },
        { name: 'texto', type: 'text', required: false },
        { name: 'evolutionId', type: 'text', required: false },
        { name: 'criadoISO', type: 'text', required: false },
      ],
      indexes: [],
    })
    app.save(colMensagens)

    // ------------------------------------------------------------------
    // faq (lista/view públicos somente-leitura; escrita só superuser)
    // ------------------------------------------------------------------
    const colFaq = new Collection({
      name: 'faq',
      type: 'base',
      listRule: '',
      viewRule: '',
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'pergunta', type: 'text', required: true },
        { name: 'resposta', type: 'text', required: true },
        { name: 'palavrasChave', type: 'text', required: false },
        { name: 'categoria', type: 'text', required: false },
        { name: 'ordem', type: 'number', required: false, onlyInt: true },
      ],
      indexes: [],
    })
    app.save(colFaq)

    // ------------------------------------------------------------------
    // Seed idempotente — 14 FAQs do domínio (10 gerais + 4 de plataforma).
    // A pergunta é chave única: reexecutar a migração não duplica linhas.
    // ------------------------------------------------------------------
    const colFaqRef = app.findCollectionByNameOrId('faq')
    const faqs = [
      {
        pergunta: 'Como abro um chamado?',
        resposta:
          'Pelo portal do cliente, clique em "Abrir Chamado" e siga os 3 passos: escolha o equipamento, descreva o problema (pode anexar fotos ou PDFs) e confirme. Você recebe um número de protocolo na hora e o chamado entra na fila inteligente com SLA.',
        palavrasChave: 'chamado abrir abrir chamado suporte atendimento protocolo ticket',
        categoria: 'geral',
        ordem: 1,
      },
      {
        pergunta: 'Como funciona a locação de equipamentos?',
        resposta:
          'Alugamos notebooks, desktops, monitores e impressoras com contrato mensal, suporte incluso e troca preventiva. Você escolhe o equipamento, definimos o prazo do contrato e o valor mensal; a entrega, instalação e devolução ficam por nossa conta.',
        palavrasChave:
          'locação locação aluguel alugar equipamento notebook impressora contrato mensal',
        categoria: 'geral',
        ordem: 2,
      },
      {
        pergunta: 'Perdi minha senha. Como recupero o acesso?',
        resposta:
          'Na tela de login, clique em "Esqueci minha senha" e informe o e-mail cadastrado: enviamos um link de redefinição. Não recebeu? Fale com o administrador da sua empresa ou com nosso suporte que redefinimos manualmente.',
        palavrasChave: 'senha senha perdida esqueci redefinir recuperar acesso login',
        categoria: 'geral',
        ordem: 3,
      },
      {
        pergunta: 'Qual o prazo de atendimento (SLA) dos chamados?',
        resposta:
          'O prazo depende do tipo e da prioridade: Crítico tem resposta em até 4h, Alta em até 8h, Média em até 24h e Baixa em até 48h (em horário comercial). A fila inteligente ordena automaticamente os chamados por prazo restante.',
        palavrasChave: 'sla prazo urgente prioridade crítico critico tempo resposta urgência',
        categoria: 'geral',
        ordem: 4,
      },
      {
        pergunta: 'Como acompanho meus chamados no portal do cliente?',
        resposta:
          'No portal do cliente (aba "Meus Chamados") você vê a lista com status, prazo SLA e técnicos responsáveis. Clicando em um chamado você vê a timeline completa: abertura, deslocamento, atendimento e conclusão.',
        palavrasChave: 'acompanhar acompanhar chamado portal cliente meus chamados status timeline',
        categoria: 'geral',
        ordem: 5,
      },
      {
        pergunta: 'Quais tipos de arquivo posso anexar num chamado?',
        resposta:
          'Aceitamos imagens (JPG, PNG, WEBP) e documentos (PDF), até 8 MB por arquivo. Fotos da tela de erro ou do equipamento aceleram muito o diagnóstico.',
        palavrasChave: 'anexo anexar arquivo foto imagem pdf print captura anexos',
        categoria: 'geral',
        ordem: 6,
      },
      {
        pergunta: 'Como peço um equipamento novo ou adicional na locação?',
        resposta:
          'Fale com o gestor da conta ou abra um chamado do tipo "Solicitação" pedindo o equipamento. Enviamos orçamento com valor mensal e prazo de entrega; após aprovação, entregamos instalado e cadastrado no painel.',
        palavrasChave:
          'solicitar novo equipamento adicional aumentar parque pedido orçamento orcamento',
        categoria: 'geral',
        ordem: 7,
      },
      {
        pergunta: 'O equipamento locado apresentou defeito. E agora?',
        resposta:
          'Abra um chamado informando o modelo e o número de série. Se não resolver remotamente, trocamos o equipamento sem custo em até 24h úteis — o contrato de locação inclui suporte e substituição.',
        palavrasChave: 'defeito quebrado defeito problema equipamento troca substituição garantia',
        categoria: 'geral',
        ordem: 8,
      },
      {
        pergunta: 'Posso encerrar uma locação antes do fim do contrato?',
        resposta:
          'Sim, com aviso de 30 dias. Encerrado o contrato, agendamos a coleta dos equipamentos e emitimos o relatório final. Não há multa nos contratos padrão.',
        palavrasChave: 'encerrar encerramento cancelar devolver devolução contrato término',
        categoria: 'geral',
        ordem: 9,
      },
      {
        pergunta: 'Como atualizo os dados de contato da minha empresa?',
        resposta:
          'O administrador da conta pode alterar contatos, endereço e filiais pelo painel (aba Filiais). Se preferir, abra um chamado de solicitação que atualizamos para você.',
        palavrasChave: 'dados contato atualizar cadastro empresa filial endereço endereco telefone',
        categoria: 'geral',
        ordem: 10,
      },
      {
        pergunta: 'Como navego no painel e para que serve cada menu?',
        resposta:
          'A barra lateral tem: Painel (visão geral), Chamados (fila e kanban), Locações, Filiais, Títulos, Relatórios, WhatsApp, Integrações e Usuários. Passe o mouse sobre cada item para ver a descrição; a busca no topo encontra chamados, equipamentos e clientes.',
        palavrasChave: 'menu navegação navegacao painel tela como usar guia plataforma',
        categoria: 'plataforma',
        ordem: 11,
      },
      {
        pergunta: 'Como abro um chamado pelo painel interno?',
        resposta:
          'No menu Chamados → "Novo Chamado". Informe cliente, equipamento, descrição do problema e o classificador define tipo, prioridade e SLA automaticamente. O chamado cai na fila inteligente e no kanban.',
        palavrasChave: 'chamado interno abrir chamado novo chamado criar chamado fila kanban',
        categoria: 'plataforma',
        ordem: 12,
      },
      {
        pergunta: 'Como anexar arquivos num chamado pelo painel?',
        resposta:
          'No formulário de chamado, no passo de descrição, use o botão de anexo (clipe de papel). São aceitos JPG, PNG, WEBP e PDF até 8 MB; os arquivos aparecem para o técnico no detalhe do chamado.',
        palavrasChave: 'anexo anexar arquivos upload print foto pdf interno painel',
        categoria: 'plataforma',
        ordem: 13,
      },
      {
        pergunta: 'Como integro o service desk com N8N ou outro sistema?',
        resposta:
          'Na tela Integrações (menu lateral) crie uma chave de API e use o endpoint /backend/v1/api/chamados com o header X-API-Key. Lá há um guia completo com exemplos de JSON para N8N criar e atualizar chamados automaticamente.',
        palavrasChave:
          'integração integracao n8n api webhook automação automacao chave api endpoint',
        categoria: 'plataforma',
        ordem: 14,
      },
    ]
    for (const f of faqs) {
      // Idempotente: se a pergunta já existe, só atualiza resposta/palavras-chave.
      let existente = null
      try {
        existente = app.findFirstRecordByFilter('faq', 'pergunta = {:p}', { p: f.pergunta })
      } catch (_) {
        existente = null
      }
      if (existente) {
        existente.set('resposta', f.resposta)
        existente.set('palavrasChave', f.palavrasChave)
        existente.set('categoria', f.categoria)
        existente.set('ordem', f.ordem)
        app.save(existente)
      } else {
        const rec = new Record(colFaqRef)
        rec.set('pergunta', f.pergunta)
        rec.set('resposta', f.resposta)
        rec.set('palavrasChave', f.palavrasChave)
        rec.set('categoria', f.categoria)
        rec.set('ordem', f.ordem)
        app.save(rec)
      }
    }
  },
  (app) => {
    // Down: remove coleções criadas (e o seed junto).
    try {
      app.delete(app.findCollectionByNameOrId('whatsapp_mensagens'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('whatsapp_conversas'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('faq'))
    } catch (_) {}
  },
)
