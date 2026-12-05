/// Módulo WhatsApp — Evolution API por CLIENTE (Fase 3, itens C/D/E).
///
/// Antes: 'iarx-service-desk' fixo em 5 pontos do arquivo — mensagem de outro
/// número era gravada como se fosse do desk de TI.
/// Agora: a instância vem da conversa (dados.instance) e o cliente é resolvido
/// por `clientes.whatsapp_instancia`. Quem não tiver instância própria usa
/// 'iarx-service-desk' (o tenant atual não muda de número).
///
/// Rotas:
///   GET  /backend/v1/whatsapp/status            (sessão)
///   POST /backend/v1/whatsapp/conectar          (sessão)  body: {instancia|clienteId}
///   GET  /backend/v1/whatsapp/qrcode            (sessão)  ?instancia=
///   POST /backend/v1/whatsapp/enviar            (sessão)  body: {numero,texto,instancia|clienteId}
///   GET  /backend/v1/whatsapp/conversas         (sessão)
///   GET  /backend/v1/whatsapp/conversas/{id}    (sessão)
///   POST /backend/v1/whatsapp/conversas/{id}    (sessão)
///   POST /backend/v1/whatsapp/webhook-teste     (sessão)
///   POST /backend/v1/whatsapp/webhook           (Evolution: header apikey)
///   POST /backend/v1/whatsapp/registrar-webhook (sessão)  aponta a instância p/ outra rota
///   GET  /backend/v1/whatsapp/instancias        (sessão)  inventário de instâncias
///
/// JSVM: callbacks em pool separado — nenhuma função de topo. Corpo via
/// e.requestInfo().body. Segredos só por $os.getenv.

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/webhook — recebe a Evolution (público, apikey)
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  // Autentica pela chave da Evolution OU pela chave de webhook do projeto.
  // A primeira é o que a Evolution realmente envia; a segunda permite testar e
  // rotacionar sem tocar no servidor da VPS.
  var chave = ''
  var chaveWebhook = ''
  try {
    chave = $os.getenv('EVOLUTION_API_KEY') || ''
    chaveWebhook = $os.getenv('EVOLUTION_WEBHOOK_KEY') || ''
  } catch (_) {
    chave = ''
    chaveWebhook = ''
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || e.request.header.get('X-API-Key') || ''
  } catch (_) {
    recebida = ''
  }
  var bate =
    recebida !== '' && (recebida === chave || (chaveWebhook !== '' && recebida === chaveWebhook))
  if (!bate) {
    return e.json(401, { ok: false, erro: 'Webhook não autorizado.' })
  }

  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  var evento = String(dados.event || '')
  if (evento.indexOf('messages.upsert') !== 0) {
    return e.json(200, { ok: true, ignorado: evento || '(sem evento)' })
  }

  // D) a instância vem do evento — nunca fixa.
  var instancia = String(dados.instance || dados.instanceName || '')
  if (!instancia) instancia = 'iarx-service-desk'

  var k = (dados.data && dados.data.key) || {}
  var remetente = String(k.remoteJid || '')
  if (!remetente || remetente.indexOf('@g.us') > 0 || remetente.indexOf('@status') === 0) {
    return e.json(200, { ok: true, ignorado: 'grupo ou status' })
  }
  var deMim = k.fromMe === true

  var msg = (dados.data && dados.data.message) || {}
  var texto = msg.conversation || ''
  if (!texto && msg.extendedTextMessage) texto = msg.extendedTextMessage.text || ''
  if (!texto && msg.imageMessage) texto = msg.imageMessage.caption || '[foto]'
  if (!texto && msg.documentMessage) texto = msg.documentMessage.caption || '[documento]'
  if (!texto && msg.audioMessage) texto = '[áudio]'
  if (!texto && msg.videoMessage) texto = msg.videoMessage.caption || '[vídeo]'
  if (!texto && msg.stickerMessage) texto = '[figurinha]'
  texto = String(texto)
  if (texto === '') return e.json(200, { ok: true, ignorado: 'sem conteúdo' })

  // Timestamp da mensagem (não o relógio do servidor).
  var agora = new Date()
  var ts = parseInt(dados.data && dados.data.messageTimestamp, 10)
  if (!isNaN(ts) && ts > 1000000000) agora = new Date(ts * 1000)
  var criadoISO =
    agora.getUTCFullYear() +
    '-' +
    ('0' + (agora.getUTCMonth() + 1)).slice(-2) +
    '-' +
    ('0' + agora.getUTCDate()).slice(-2) +
    ' ' +
    ('0' + agora.getUTCHours()).slice(-2) +
    ':' +
    ('0' + agora.getUTCMinutes()).slice(-2) +
    ':' +
    ('0' + agora.getUTCSeconds()).slice(-2)

  var evolutionId = String(k.id || '').replace(/[^A-Za-z0-9_.:\-]/g, '')
  // C) dedup: reentrega da Evolution não grava duas vezes.
  if (evolutionId) {
    try {
      var dup = $app.findRecordsByFilter(
        'whatsapp_mensagens',
        'evolutionId = "' + evolutionId + '"',
        '',
        1,
        0,
      )
      if (dup.length > 0) {
        return e.json(200, { ok: true, duplicado: true, id: dup[0].id })
      }
    } catch (_) {}
  }

  var telefone = remetente.split('@')[0]

  // Conversa por (instancia, telefone): o mesmo cliente em dois números não se mistura.
  var conversa = null
  try {
    var achadas = $app.findRecordsByFilter(
      'whatsapp_conversas',
      'instancia = "' + instancia + '" && telefone = "' + telefone + '"',
      '',
      1,
      0,
    )
    if (achadas.length > 0) conversa = achadas[0]
  } catch (_) {
    // conversas antigas não têm instancia: cai na busca só por telefone
    try {
      var antigas = $app.findRecordsByFilter(
        'whatsapp_conversas',
        'telefone = "' + telefone + '"',
        '',
        1,
        0,
      )
      if (antigas.length > 0) conversa = antigas[0]
    } catch (_) {}
  }
  if (!conversa) {
    conversa = new Record($app.findCollectionByNameOrId('whatsapp_conversas'))
    conversa.set('telefone', telefone)
    conversa.set(
      'contato',
      String(dados.data && dados.data.pushName ? dados.data.pushName : telefone),
    )
    conversa.set('chamadoNumero', '')
    conversa.set('modo', 'real')
    conversa.set('notas', '')
    conversa.set('naoLidas', 0)
  }
  // D) preenche instância e vínculo com o cliente quando faltam.
  conversa.set('instancia', instancia)
  conversa.set('ultimaMensagemISO', criadoISO)
  if (!deMim) conversa.set('naoLidas', conversa.getInt('naoLidas') + 1)
  if (!conversa.getString('cliente_id')) {
    try {
      var cls = $app.findRecordsByFilter(
        'clientes',
        'whatsapp_instancia = "' + instancia + '"',
        '',
        1,
        0,
      )
      if (cls.length > 0) conversa.set('cliente_id', cls[0].id)
    } catch (_) {}
  }
  try {
    $app.save(conversa)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar conversa: ' + String(err) })
  }

  var m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
  m.set('conversaId', conversa.id)
  m.set('autor', deMim ? 'atendente' : 'cliente')
  m.set('texto', texto)
  m.set('evolutionId', evolutionId)
  m.set('criadoISO', criadoISO)
  m.set('instancia', instancia)
  try {
    $app.save(m)
  } catch (err) {
    var errTxt = String(err)
    if (errTxt.indexOf('UNIQUE') >= 0 || errTxt.indexOf('unique') >= 0) {
      return e.json(200, { ok: true, duplicado: true, conversaId: conversa.id })
    }
    return e.json(500, { ok: false, erro: 'Falha ao gravar mensagem: ' + errTxt })
  }
  return e.json(200, { ok: true, conversaId: conversa.id, instancia: instancia, id: m.id })
})

// ---------------------------------------------------------------------------
// GET /backend/v1/whatsapp/status — estado da instância (sessão)
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/status', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var url = ''
  var key = ''
  try {
    url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    key = $os.getenv('EVOLUTION_API_KEY') || ''
  } catch (_) {}
  if (!url || !key) {
    return e.json(200, { ok: true, configurado: false, estado: 'nao_configurado' })
  }
  var instancia = String(e.request.url.query().get('instancia') || '') || 'iarx-service-desk'
  var res
  try {
    res = $http.send({
      url: url + '/instance/connectionState/' + instancia,
      method: 'GET',
      headers: { 'Content-Type': 'application/json', apikey: key },
      timeout: 30,
    })
  } catch (err) {
    return e.json(200, {
      ok: true,
      configurado: true,
      estado: 'disconnected',
      detalhe: String(err),
    })
  }
  if (res.statusCode >= 400) {
    return e.json(200, {
      ok: true,
      configurado: true,
      instancia: instancia,
      estado: 'disconnected',
      detalhe: 'Instância não criada (HTTP ' + res.statusCode + ').',
    })
  }
  var d = res.json || {}
  var bruto = String((d.instance && d.instance.state) || d.state || '')
  var estado =
    bruto.toLowerCase() === 'open'
      ? 'connected'
      : bruto.toLowerCase() === 'connecting'
        ? 'connecting'
        : 'disconnected'
  return e.json(200, {
    ok: true,
    configurado: true,
    instancia: instancia,
    estado: estado,
    raw: bruto,
  })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/conectar — cria/verifica a instância (sessão)
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/conectar', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var url = ''
  var key = ''
  try {
    url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    key = $os.getenv('EVOLUTION_API_KEY') || ''
  } catch (_) {}
  if (!url || !key) {
    return e.json(503, { ok: false, erro: 'nao_configurado' })
  }
  var corpo = {}
  try {
    var info = e.requestInfo()
    corpo = (info && info.body) || {}
  } catch (_) {
    corpo = {}
  }
  // D) instância por cliente: pede a do body, senão a do cliente, senão a padrão.
  var instancia = String(corpo.instancia || '')
  if (!instancia && corpo.clienteId) {
    try {
      instancia = $app
        .findRecordById('clientes', String(corpo.clienteId))
        .getString('whatsapp_instancia')
    } catch (_) {}
  }
  if (!instancia) instancia = 'iarx-service-desk'
  instancia = instancia.replace(/[^A-Za-z0-9_-]/g, '')
  if (!instancia) {
    return e.json(400, { ok: false, erro: 'Instância inválida.' })
  }

  var chamar = function (metodo, caminho, body) {
    try {
      var r = $http.send({
        url: url + caminho,
        method: metodo,
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: body ? JSON.stringify(body) : '',
        timeout: 30,
      })
      return { ok: r.statusCode < 400, status: r.statusCode, dados: r.json || {} }
    } catch (err) {
      return { ok: false, status: 0, dados: { error: String(err) } }
    }
  }

  var res = chamar('GET', '/instance/connectionState/' + instancia, null)
  var criada = false
  if (!res.ok) {
    var baseWebhook = ''
    try {
      baseWebhook = ($os.getenv('EVOLUTION_WEBHOOK_URL') || '').replace(/\/+$/, '')
    } catch (_) {}
    var novo = { instanceName: instancia, integration: 'WHATSAPP-BAILEYS', qrcode: true }
    if (baseWebhook) {
      novo.webhook = {
        url: baseWebhook + '/backend/v1/whatsapp/webhook',
        byEvents: false,
        base64: true,
      }
    }
    res = chamar('POST', '/instance/create', novo)
    if (!res.ok) {
      return e.json(502, {
        ok: false,
        erro: 'evolution_erro',
        instancia: instancia,
        detalhe: res.dados,
      })
    }
    criada = true
  }
  return e.json(200, { ok: true, instancia: instancia, criada: criada })
})

// ---------------------------------------------------------------------------
// GET /backend/v1/whatsapp/qrcode (sessão)
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/qrcode', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var url = ''
  var key = ''
  try {
    url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    key = $os.getenv('EVOLUTION_API_KEY') || ''
  } catch (_) {}
  if (!url || !key) {
    return e.json(503, { ok: false, erro: 'nao_configurado' })
  }
  var instancia = String(e.request.url.query().get('instancia') || '') || 'iarx-service-desk'
  instancia = instancia.replace(/[^A-Za-z0-9_-]/g, '')
  var res
  try {
    res = $http.send({
      url: url + '/instance/connect/' + instancia,
      method: 'GET',
      headers: { 'Content-Type': 'application/json', apikey: key },
      timeout: 30,
    })
  } catch (err) {
    return e.json(502, { ok: false, erro: 'evolution_erro', mensagem: String(err) })
  }
  if (res.statusCode >= 400) {
    return e.json(502, {
      ok: false,
      erro: 'evolution_erro',
      status: res.statusCode,
      detalhe: res.json || {},
    })
  }
  var d = res.json || {}
  return e.json(200, {
    ok: true,
    instancia: instancia,
    qrBase64: String(d.base64 || ''),
    pairingCode: String(d.code || d.pairingCode || ''),
  })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/enviar (sessão)
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/enviar', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var url = ''
  var key = ''
  try {
    url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    key = $os.getenv('EVOLUTION_API_KEY') || ''
  } catch (_) {}
  if (!url || !key) {
    return e.json(503, { ok: false, erro: 'nao_configurado' })
  }
  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  var numero = typeof dados.numero === 'string' ? dados.numero.trim() : ''
  var texto = typeof dados.texto === 'string' ? dados.texto.trim() : ''
  if (!numero || !texto) {
    return e.json(400, { ok: false, erro: 'Informe numero e texto.' })
  }
  var instancia = String(dados.instancia || '')
  if (!instancia && dados.clienteId) {
    try {
      instancia = $app
        .findRecordById('clientes', String(dados.clienteId))
        .getString('whatsapp_instancia')
    } catch (_) {}
  }
  if (!instancia) instancia = 'iarx-service-desk'
  instancia = instancia.replace(/[^A-Za-z0-9_-]/g, '')
  try {
    var res = $http.send({
      url: url + '/message/sendText/' + instancia,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify({ number: numero, text: texto }),
      timeout: 30,
    })
    if (res.statusCode >= 400) {
      return e.json(502, {
        ok: false,
        erro: 'evolution_erro',
        instancia: instancia,
        detalhe: res.json || {},
      })
    }
    return e.json(200, { ok: true, instancia: instancia })
  } catch (err) {
    return e.json(502, { ok: false, erro: 'evolution_erro', mensagem: String(err) })
  }
})

// ---------------------------------------------------------------------------
// Conversas (sessão)
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/conversas', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  var regs = []
  try {
    regs = $app.findRecordsByFilter('whatsapp_conversas', '', '-ultimaMensagemISO', 300, 0)
  } catch (_) {
    regs = []
  }
  var conversas = []
  for (var i = 0; i < regs.length; i++) {
    var c = regs[i]
    conversas.push({
      id: c.id,
      telefone: c.getString('telefone'),
      contato: c.getString('contato'),
      chamadoNumero: c.getString('chamadoNumero'),
      resolvida: c.getBool('resolvida'),
      notas: c.getString('notas'),
      naoLidas: c.getInt('naoLidas'),
      ultimaMensagemISO: c.getString('ultimaMensagemISO'),
      instancia: c.getString('instancia'),
      cliente_id: c.getString('cliente_id'),
    })
  }
  return e.json(200, { ok: true, conversas: conversas })
})

routerAdd('GET', '/backend/v1/whatsapp/conversas/{id}', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  var msgs = []
  try {
    msgs = $app.findRecordsByFilter(
      'whatsapp_mensagens',
      'conversaId = "' + String(e.request.pathValue('id')) + '"',
      '+criadoISO',
      500,
      0,
    )
  } catch (_) {
    msgs = []
  }
  var mensagens = []
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i]
    mensagens.push({
      id: m.id,
      autor: m.getString('autor'),
      texto: m.getString('texto'),
      criadoISO: m.getString('criadoISO'),
      evolutionId: m.getString('evolutionId'),
    })
  }
  return e.json(200, { ok: true, mensagens: mensagens })
})

routerAdd('POST', '/backend/v1/whatsapp/conversas/{id}', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  var conversa
  try {
    conversa = $app.findRecordById('whatsapp_conversas', e.request.pathValue('id'))
  } catch (_) {
    return e.json(404, { ok: false, erro: 'Conversa não encontrada.' })
  }
  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  if (typeof dados.chamadoNumero === 'string')
    conversa.set('chamadoNumero', dados.chamadoNumero.trim())
  if (typeof dados.resolvida === 'boolean') conversa.set('resolvida', dados.resolvida)
  if (typeof dados.notas === 'string') conversa.set('notas', dados.notas)
  if (dados.marcarLida === true) conversa.set('naoLidas', 0)
  try {
    $app.save(conversa)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'Falha ao salvar conversa: ' + String(err) })
  }
  return e.json(200, { ok: true })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/webhook-teste (sessão) — mesmo caminho de gravação
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/webhook-teste', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  var telefone = String(dados.telefone || '').trim()
  var texto = String(dados.texto || '').trim()
  var autor = dados.autor === 'atendente' ? 'atendente' : 'cliente'
  var instancia = String(dados.instancia || 'demo') || 'demo'
  if (!telefone || !texto) {
    return e.json(400, { ok: false, erro: 'Informe telefone e texto.' })
  }
  var agora = new Date()
  var criadoISO =
    agora.getUTCFullYear() +
    '-' +
    ('0' + (agora.getUTCMonth() + 1)).slice(-2) +
    '-' +
    ('0' + agora.getUTCDate()).slice(-2) +
    ' ' +
    ('0' + agora.getUTCHours()).slice(-2) +
    ':' +
    ('0' + agora.getUTCMinutes()).slice(-2) +
    ':' +
    ('0' + agora.getUTCSeconds()).slice(-2)
  var conversa = null
  try {
    var achadas = $app.findRecordsByFilter(
      'whatsapp_conversas',
      'telefone = "' + telefone + '"',
      '',
      1,
      0,
    )
    if (achadas.length > 0) conversa = achadas[0]
  } catch (_) {}
  if (!conversa) {
    conversa = new Record($app.findCollectionByNameOrId('whatsapp_conversas'))
    conversa.set('telefone', telefone)
    conversa.set('contato', String(dados.contato || telefone))
    conversa.set('chamadoNumero', '')
    conversa.set('modo', 'demo_bd')
    conversa.set('notas', '')
    conversa.set('naoLidas', 0)
  }
  conversa.set('instancia', instancia)
  conversa.set('ultimaMensagemISO', criadoISO)
  if (autor === 'cliente') conversa.set('naoLidas', conversa.getInt('naoLidas') + 1)
  try {
    $app.save(conversa)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar conversa: ' + String(err) })
  }
  var m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
  m.set('conversaId', conversa.id)
  m.set('autor', autor)
  m.set('texto', texto)
  m.set('evolutionId', '')
  m.set('criadoISO', criadoISO)
  m.set('instancia', instancia)
  try {
    $app.save(m)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar mensagem: ' + String(err) })
  }
  return e.json(200, { ok: true, conversaId: conversa.id })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/registrar-webhook (sessão) — E)
// Aponta o webhook de uma instância para uma URL/chave escolhidas.
// Serve para ligar 'grupo-bhc' (Financeiro) sem abrir o painel da Evolution.
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/registrar-webhook', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var url = ''
  var key = ''
  try {
    url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    key = $os.getenv('EVOLUTION_API_KEY') || ''
  } catch (_) {}
  if (!url || !key) {
    return e.json(503, { ok: false, erro: 'nao_configurado' })
  }
  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  var instancia = String(dados.instancia || '').replace(/[^A-Za-z0-9_-]/g, '')
  var alvo = String(dados.url || '')
  if (!instancia || !alvo) {
    return e.json(400, { ok: false, erro: 'Informe instancia e url.' })
  }
  // A chave de destino NUNCA vem do corpo da requisição (não aceita segredo do
  // chamador): sai do secret do próprio projeto.
  var chaveDestino = ''
  try {
    var nomeSecret = String(dados.secret || 'EVOLUTION_WEBHOOK_KEY')
    chaveDestino = $os.getenv(nomeSecret) || ''
  } catch (_) {}
  if (!chaveDestino) {
    return e.json(503, { ok: false, erro: 'secret_ausente' })
  }
  var eventos =
    Array.isArray(dados.eventos) && dados.eventos.length > 0 ? dados.eventos : ['MESSAGES_UPSERT']
  // A Evolution v2.3.x espera o corpo ANINHADO em `webhook` (medido: enviar
  // plano devolve 400 "instance requires property webhook").
  var corpo = {
    webhook: {
      enabled: true,
      url: alvo,
      webhookByEvents: false,
      webhookBase64: false,
      events: eventos,
      headers: { apikey: chaveDestino, 'Content-Type': 'application/json' },
    },
  }
  try {
    var r = $http.send({
      url: url + '/webhook/set/' + instancia,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify(corpo),
      timeout: 30,
    })
    var achou = {}
    try {
      var g = $http.send({
        url: url + '/webhook/find/' + instancia,
        method: 'GET',
        headers: { 'Content-Type': 'application/json', apikey: key },
        timeout: 30,
      })
      achou = g.json || {}
    } catch (_) {}
    return e.json(200, {
      ok: r.statusCode < 400,
      status: r.statusCode,
      instancia: instancia,
      resposta: r.json || {},
      conferido: achou,
    })
  } catch (err) {
    return e.json(502, { ok: false, erro: 'evolution_erro', mensagem: String(err) })
  }
})

// ---------------------------------------------------------------------------
// GET /backend/v1/whatsapp/instancias (sessão) — D) inventário
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/instancias', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var clientes = []
  try {
    var cs = $app.findRecordsByFilter('clientes', '', 'nome', 200, 0)
    for (var i = 0; i < cs.length; i++) {
      clientes.push({
        id: cs[i].id,
        nome: cs[i].getString('nome'),
        whatsapp_instancia: cs[i].getString('whatsapp_instancia'),
      })
    }
  } catch (_) {}
  var porInstancia = {}
  try {
    var convs = $app.findRecordsByFilter('whatsapp_conversas', '', '-ultimaMensagemISO', 500, 0)
    for (var j = 0; j < convs.length; j++) {
      var inst = convs[j].getString('instancia') || '(antigas sem instância)'
      porInstancia[inst] = (porInstancia[inst] || 0) + 1
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    padrao: 'iarx-service-desk',
    clientes: clientes,
    conversas_por_instancia: porInstancia,
  })
})
