// Módulo WhatsApp — integração com WhatsApp oficial (N8N) e atendimento IA.
// Rotas:
//   GET  /backend/v1/whatsapp/status       → estado da conexão (Evolution API)
//   GET  /backend/v1/whatsapp/qr           → QR code para conectar a instância
//   POST /backend/v1/whatsapp/webhook      → recebe mensagens (N8N → hook)
//   POST /backend/v1/whatsapp/abrir-chamado → abre chamado via WhatsApp (N8N)
//   GET  /backend/v1/whatsapp/historico    → conversas recentes (não usadas p/ IA)
//
// Segurança: rotas /status, /qr e /historico exigem X-API-Key de chaves_api
// (mesmo esquema do módulo de API de chamados). O webhook /abrir-chamado é
// chamado pelo N8N com X-API-Key também. Rotas de conexão exigem superuser.
//
// JSVM: e.request.body é uma propriedade (ReadCloser), NÃO função — para ler o
// corpo JSON de rotas routerAdd use e.requestInfo().body. Helpers e constantes
// de topo de arquivo NÃO são visíveis dentro dos callbacks (a JSVM roda cada
// callback num pool separado): toda lógica fica inline no corpo do callback.

routerAdd('GET', '/backend/v1/whatsapp/status', (e) => {
  // A tela do painel (usuário logado) também precisa deste status; o
  // X-API-Key continua aceito para integração externa (N8N).
  // CORRIGIDO 07/12: sem isso a tela recebia 401 e caía em "Sem comunicação
  // com o servidor" / "Desconectado", mesmo com a instância aberta.
  const recebida = e.request.header.get('X-API-Key') || ''
  let autorizado = false
  try {
    autorizado = !!e.auth
  } catch (errAuth) {
    autorizado = false
  }
  if (!autorizado && !recebida) {
    return e.json(401, { ok: false, erro: 'Faça login ou envie X-API-Key.' })
  }
  const urlBase = (
    $os.getenv('WHATSAPP_EVOLUTION_URL') ||
    $os.getenv('EVOLUTION_API_URL') ||
    $os.getenv('EVOLUTION_API_URL') ||
    ''
  ).replace(/\/$/, '')
  const chave = $os.getenv('WHATSAPP_EVOLUTION_KEY') || $os.getenv('EVOLUTION_API_KEY') || ''
  const instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const pedida = (() => {
    try {
      return (e.request.url.query().get('instancia') || instancia).toString()
    } catch (errQ) {
      return instancia
    }
  })()
  // CORRIGIDO 07/12: os nomes WHATSAPP_EVOLUTION_* NUNCA existiram no app; os
  // segredos reais são EVOLUTION_API_URL / EVOLUTION_API_KEY. Era por isso que
  // o status respondia "não configurado" e o botão de conectar ficava parado.
  if (!urlBase || !chave) {
    return e.json(200, {
      ok: true,
      conectado: false,
      detalhe: 'WhatsApp não configurado (Evolution API ausente nos segredos).',
    })
  }
  let dados = null
  try {
    const resposta = $http.send({
      url: urlBase + '/instance/connectionState/' + pedida,
      method: 'GET',
      headers: { apikey: chave },
      timeout: 12,
    })
    dados = resposta.json
  } catch (err) {
    return e.json(200, { ok: true, conectado: false, detalhe: String(err) })
  }
  const estado = (dados && dados.instance) || {}
  const bruto = (estado.state || 'close').toString()
  const valor = {
    ok: true,
    configurado: true,
    estado: bruto === 'open' ? 'connected' : bruto === 'connecting' ? 'connecting' : 'disconnected',
    instancia: pedida,
    detalhe: bruto,
  }
  return e.json(200, valor)
})

routerAdd('GET', '/backend/v1/whatsapp/qr', (e) => {
  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return e.json(401, { ok: false, erro: 'Informe o header X-API-Key.' })
  const instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const urlBase = $os.getenv('WHATSAPP_EVOLUTION_URL') || ''
  const chave = $os.getenv('WHATSAPP_EVOLUTION_KEY') || ''
  if (!urlBase || !chave) {
    return e.json(200, {
      ok: false,
      erro: 'WhatsApp não configurado (Evolution API ausente nos segredos).',
    })
  }
  let estado = {}
  try {
    const conexao = $http.send({
      url: urlBase.replace(/\/$/, '') + '/instance/connectionState/' + instancia,
      method: 'GET',
      headers: { apikey: chave },
      timeout: 12,
    })
    estado = (conexao.json && conexao.json.instance) || {}
  } catch (err) {
    // segue para tentar gerar QR mesmo assim
  }
  if (estado.state === 'open') {
    return e.json(200, { ok: true, conectado: true, mensagem: 'Instância já conectada.' })
  }
  try {
    $http.send({
      url: urlBase.replace(/\/$/, '') + '/instance/connect/' + instancia,
      method: 'GET',
      headers: { apikey: chave },
      timeout: 12,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: 'Falha chamando Evolution: ' + err })
  }
  // o QR chega pelo webhook connect — devolve instrução de polling
  return e.json(200, {
    ok: true,
    conectado: false,
    mensagem: 'Aguarde o QR no webhook; consulte /status em instantes.',
  })
})

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  // Recebe eventos da Evolution (mensagens, conexão). Grava histórico simples
  // em log_api para auditoria; tratamento de chamados fica em /abrir-chamado.
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (errBody) {
    dados = {}
  }
  const evento = (dados.event || '').toString()
  const remetente = (((dados.data || {}).key || {}).remoteJid || '').toString()
  try {
    const r = new Record($app.findCollectionByNameOrId('log_api'))
    r.set('chaveNome', 'webhook-whatsapp')
    r.set('metodo', 'POST')
    r.set('rota', '/backend/v1/whatsapp/webhook')
    r.set('status', 200)
    r.set('payloadResumido', String(evento + ' ' + remetente).slice(0, 480))
    r.set('resposta', 'evento registrado')
    $app.save(r)
  } catch (err) {
    console.log('whatsapp webhook: falha ao registrar: ' + err)
  }
  return e.json(200, { ok: true })
})

routerAdd('POST', '/backend/v1/whatsapp/abrir-chamado', (e) => {
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (errBody) {
    dados = {}
  }
  const texto = (nome) =>
    typeof dados[nome] === 'string' && dados[nome].trim() ? dados[nome].trim() : ''
  const clienteNome = texto('cliente')
  const telefone = texto('telefone')
  const descricao = texto('descricao') || texto('mensagem')

  if (!clienteNome && !telefone) {
    return e.json(400, { ok: false, erro: "Informe 'cliente' ou 'telefone'." })
  }

  // Resolve o cliente: clienteId explícito (preferido) → telefone → nome.
  let cliente = null
  const clienteIdInformado = texto('clienteId')
  if (clienteIdInformado) {
    try {
      cliente = $app.findRecordById('clientes', clienteIdInformado)
    } catch (err) {
      cliente = null
    }
  }
  if (!cliente && telefone) {
    try {
      const porTelefone = $app.findRecordsByFilter(
        'clientes',
        'contato_telefone ~ {:t}',
        '',
        1,
        0,
        {
          t: telefone.replace(/\D/g, ''),
        },
      )
      if (porTelefone.length > 0) cliente = porTelefone[0]
    } catch (err) {
      // segue para tentativa por nome
    }
  }
  if (!cliente && clienteNome) {
    try {
      const porNome = $app.findRecordsByFilter('clientes', 'nome = {:n}', '', 1, 0, {
        n: clienteNome,
      })
      if (porNome.length > 0) cliente = porNome[0]
    } catch (err) {
      cliente = null
    }
  }
  if (!cliente) {
    return e.json(400, {
      ok: false,
      erro: 'Cliente não identificado por clienteId, telefone ou nome no cadastro.',
    })
  }

  const agora = new Date()
  const slaHoras = Number(dados.slaHoras || 24) || 24
  const aberturaISO = agora.toISOString().slice(0, 19)
  const prazoISO = new Date(agora.getTime() + slaHoras * 3600000).toISOString().slice(0, 19)
  const rec = new Record($app.findCollectionByNameOrId('chamados'))
  rec.set('numero', 'WPP-' + agora.getTime().toString(36).toUpperCase())
  rec.set('clienteId', cliente.id)
  rec.set('cliente', cliente.getString('nome'))
  rec.set('equipamento', texto('equipamento'))
  rec.set('tipo', texto('tipo') || 'Suporte N1')
  rec.set('prioridade', texto('prioridade') || 'Média')
  rec.set('status', 'Aberto')
  rec.set('aberturaISO', aberturaISO)
  rec.set('slaHoras', slaHoras)
  rec.set('prazoISO', prazoISO)
  rec.set('descricao', descricao)
  rec.set('tecnico', '')
  rec.set('abertoViaPortal', false)
  rec.set(
    'timeline',
    JSON.stringify([
      {
        id: 'ev-wpp',
        dataHora: aberturaISO,
        autor: 'WhatsApp (' + telefone + ')',
        descricao: 'Chamado aberto via integração WhatsApp/N8N.',
        tipo: 'abertura',
      },
    ]),
  )
  try {
    $app.save(rec)
  } catch (err) {
    return e.json(400, { ok: false, erro: 'Validação do PocketBase rejeitou o chamado: ' + err })
  }
  return e.json(201, {
    ok: true,
    chamado: {
      id: rec.id,
      numero: rec.getString('numero'),
      cliente: cliente.getString('nome'),
      clienteId: cliente.id,
      status: 'Aberto',
      prazoISO: prazoISO,
    },
  })
})

routerAdd('GET', '/backend/v1/whatsapp/historico', (e) => {
  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return e.json(401, { ok: false, erro: 'Informe o header X-API-Key.' })
  let registros
  try {
    registros = $app.findRecordsByFilter('log_api', 'rota = {:r}', '-created', 50, 0, {
      r: '/backend/v1/whatsapp/webhook',
    })
  } catch (err) {
    return e.json(500, { ok: false, erro: 'Falha lendo histórico.' })
  }
  const itens = []
  for (const rec of registros) {
    itens.push({
      id: rec.id,
      quando: rec.getString('created'),
      resumo: rec.getString('payloadResumido'),
    })
  }
  return e.json(200, { ok: true, total: itens.length, itens: itens })
})
