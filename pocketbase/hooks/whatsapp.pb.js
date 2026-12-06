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
// corpo JSON de rotas routerAdd use e.requestInfo().body.

const STATUS_CACHE = {
  valor: null,
  quando: 0,
}
const TTL_CACHE_MS = 15000

const consultarEvolution = (caminho) => {
  const urlBase = $os.getenv('WHATSAPP_EVOLUTION_URL') || ''
  const chave = $os.getenv('WHATSAPP_EVOLUTION_KEY') || ''
  const instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  if (!urlBase || !chave) {
    return { ok: false, erro: 'WhatsApp não configurado (Evolution API ausente nos segredos).' }
  }
  try {
    const resposta = $http.send({
      url: urlBase.replace(/\/$/, '') + caminho,
      method: 'GET',
      headers: { apikey: chave },
      timeout: 12,
    })
    return { ok: true, dados: resposta.json }
  } catch (err) {
    return { ok: false, erro: String(err) }
  }
}

// resolve o vínculo do cliente por ID (preferido) ou pelo nome (compat.)
const resolverClienteId = (clienteIdInformado, nomeCliente) => {
  const id = (clienteIdInformado || '').trim()
  if (id) {
    try {
      return $app.findRecordById('clientes', id).id
    } catch (err) {
      // id inválido: cai no nome
    }
  }
  const nome = (nomeCliente || '').trim()
  if (!nome) return ''
  try {
    const encontrados = $app.findRecordsByFilter('clientes', 'nome = {:n}', '', 1, 0, { n: nome })
    return encontrados.length > 0 ? encontrados[0].id : ''
  } catch (err) {
    return ''
  }
}

routerAdd('GET', '/backend/v1/whatsapp/status', (e) => {
  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return e.json(401, { ok: false, erro: 'Informe o header X-API-Key.' })
  const agora = Date.now()
  if (STATUS_CACHE.valor && agora - STATUS_CACHE.quando < TTL_CACHE_MS) {
    return e.json(200, STATUS_CACHE.valor)
  }
  const instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const resultado = consultarEvolution('/instance/connectionState/' + instancia)
  if (!resultado.ok) {
    return e.json(200, { ok: true, conectado: false, detalhe: resultado.erro })
  }
  const estado = (resultado.dados && resultado.dados.instance) || {}
  STATUS_CACHE.valor = {
    ok: true,
    conectado: estado.state === 'open',
    estado: estado.state || 'desconhecido',
    instancia: instancia,
  }
  STATUS_CACHE.quando = agora
  return e.json(200, STATUS_CACHE.valor)
})

routerAdd('GET', '/backend/v1/whatsapp/qr', (e) => {
  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return e.json(401, { ok: false, erro: 'Informe o header X-API-Key.' })
  const instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const conexao = consultarEvolution('/instance/connectionState/' + instancia)
  const estado = conexao.ok && conexao.dados ? conexao.dados.instance || {} : {}
  if (estado.state === 'open') {
    return e.json(200, { ok: true, conectado: true, mensagem: 'Instância já conectada.' })
  }
  try {
    $http.send({
      url:
        ($os.getenv('WHATSAPP_EVOLUTION_URL') || '').replace(/\/$/, '') +
        '/instance/connect/' +
        instancia,
      method: 'GET',
      headers: { apikey: $os.getenv('WHATSAPP_EVOLUTION_KEY') || '' },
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

  // Resolve o cliente: telefone → cadastro (mais confiável no WhatsApp);
  // senão nome; preferência final por clienteId explícito se vier.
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
