/// Módulo WhatsApp — integração real com a Evolution API do cliente (VPS).
///
/// Os segredos EVOLUTION_API_URL e EVOLUTION_API_KEY são lidos do ambiente
/// ($os.getenv). Enquanto não estiverem preenchidos no painel Skip Cloud, as
/// rotas de conexão respondem 503 com instruções e a UI mostra "modo Demo".
///
/// Rotas (sem regras de API — o acesso é autenticado pela API Key da própria
/// Evolution no webhook; as demais validam a presença dos segredos):
///   GET  /backend/v1/whatsapp/status   → estado da conexão (connected/…)
///   POST /backend/v1/whatsapp/conectar → cria/verifica a instância na Evolution
///   GET  /backend/v1/whatsapp/qrcode   → QR Code de pareamento (base64)
///   POST /backend/v1/whatsapp/enviar   → envia mensagem real (message/sendText)
///   GET  /backend/v1/whatsapp/conversas     → lista conversas (sessão)
///   GET  /backend/v1/whatsapp/conversas/{id} → mensagens (sessão)
///   POST /backend/v1/whatsapp/conversas/{id} → vínculo/notas/lida (sessão)
///   POST /backend/v1/whatsapp/webhook-teste  → grava mensagem no banco (sessão)
///
/// Rota pública (chamada pela Evolution da VPS):
///   POST /backend/v1/whatsapp/webhook  → recebe eventos messages.upsert etc.
///                                        Autentica pela API Key da Evolution.
///
/// NOTA (JSVM): corpo de requisição lê-se com e.requestInfo().body —
/// e.request.body() lança TypeError (ReadCloser não é função). E callbacks do
/// JSVM rodam em pool separado: TODA a lógica vai inline no callback.

// ---------------------------------------------------------------------------
// GET /backend/v1/whatsapp/status
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/status', (e) => {
  // P0 (05/12/2026): estas rotas estavam abertas — anonimo conseguia parear o
  // proprio celular no lugar da empresa e enviar pelo numero dela. Agora
  // exigem sessao. O webhook segue aberto porque quem chama e a Evolution,
  // autenticada pelo header apikey.
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  const url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
  const key = $os.getenv('EVOLUTION_API_KEY') || ''
  if (!url || !key) {
    return e.json(200, {
      ok: true,
      configurado: false,
      estado: 'nao_configurado',
      mensagem:
        'Integração WhatsApp não configurada. Preencha os segredos EVOLUTION_API_URL e EVOLUTION_API_KEY no painel Skip Cloud para conectar à VPS.',
    })
  }
  let res
  try {
    res = $http.send({
      url: url + '/instance/connectionState/iarx-service-desk',
      method: 'GET',
      headers: { 'Content-Type': 'application/json', apikey: key },
      timeout: 30,
    })
  } catch (err) {
    return e.json(200, {
      ok: true,
      configurado: true,
      estado: 'disconnected',
      detalhe: 'Evolution API inacessível: ' + String(err),
    })
  }
  if (res.statusCode >= 400) {
    return e.json(200, {
      ok: true,
      configurado: true,
      estado: 'disconnected',
      detalhe: 'Instância ainda não criada (a Evolution respondeu ' + res.statusCode + ').',
    })
  }
  const dados = res.json || {}
  const bruto = String((dados.instance && dados.instance.state) || dados.state || '')
  const estado =
    bruto.toLowerCase() === 'open'
      ? 'connected'
      : bruto.toLowerCase() === 'connecting'
        ? 'connecting'
        : 'disconnected'
  return e.json(200, { ok: true, configurado: true, estado: estado, raw: bruto })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/conectar — cria/verifica instância na Evolution
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/conectar', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  const url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
  const key = $os.getenv('EVOLUTION_API_KEY') || ''
  if (!url || !key) {
    return e.json(503, {
      ok: false,
      erro: 'nao_configurado',
      mensagem:
        'Segredos EVOLUTION_API_URL e EVOLUTION_API_KEY não preenchidos no painel Skip Cloud. Sem eles, não há como falar com a VPS.',
    })
  }
  const chamar = (metodo, caminho, corpo) => {
    try {
      const res = $http.send({
        url: url + caminho,
        method: metodo,
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: corpo ? JSON.stringify(corpo) : '',
        timeout: 30,
      })
      return { ok: res.statusCode < 400, status: res.statusCode, dados: res.json || {} }
    } catch (err) {
      return { ok: false, status: 0, dados: { error: String(err) } }
    }
  }
  // 1) A instância já existe?
  let res = chamar('GET', '/instance/connectionState/iarx-service-desk', null)
  if (!res.ok) {
    // 2) Não existe — cria com webhook apontando para este backend.
    const baseWebhook = ($os.getenv('EVOLUTION_WEBHOOK_URL') || '').replace(/\/+$/, '')
    const corpo = {
      instanceName: 'iarx-service-desk',
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
    }
    if (baseWebhook) {
      corpo.webhook = {
        url: baseWebhook + '/backend/v1/whatsapp/webhook',
        byEvents: false,
        base64: true,
      }
    }
    res = chamar('POST', '/instance/create', corpo)
    if (!res.ok) {
      return e.json(502, {
        ok: false,
        erro: 'evolution_erro',
        mensagem: 'A Evolution API recusou a criação da instância.',
        detalhe: res.dados,
      })
    }
  }
  return e.json(200, { ok: true, mensagem: 'Instância pronta para pareamento.' })
})

// ---------------------------------------------------------------------------
// GET /backend/v1/whatsapp/qrcode — busca o QR de pareamento
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/qrcode', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  const url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
  const key = $os.getenv('EVOLUTION_API_KEY') || ''
  if (!url || !key) {
    return e.json(503, {
      ok: false,
      erro: 'nao_configurado',
      mensagem:
        'Segredos EVOLUTION_API_URL e EVOLUTION_API_KEY não preenchidos no painel Skip Cloud.',
    })
  }
  let res
  try {
    res = $http.send({
      url: url + '/instance/connect/iarx-service-desk',
      method: 'GET',
      headers: { 'Content-Type': 'application/json', apikey: key },
      timeout: 30,
    })
  } catch (err) {
    return e.json(502, {
      ok: false,
      erro: 'evolution_erro',
      mensagem: 'Evolution API inacessível: ' + String(err),
    })
  }
  if (res.statusCode >= 400) {
    return e.json(502, {
      ok: false,
      erro: 'evolution_erro',
      mensagem: 'Não foi possível obter o QR Code (Evolution respondeu ' + res.statusCode + ').',
      detalhe: res.json || {},
    })
  }
  // Evolution devolve { base64: "data:image/png;base64,…", code: "2@…" }
  const dados = res.json || {}
  return e.json(200, {
    ok: true,
    qrBase64: String(dados.base64 || ''),
    pairingCode: String(dados.code || dados.pairingCode || ''),
  })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/enviar — envio real de mensagem de texto
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/enviar', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  const url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
  const key = $os.getenv('EVOLUTION_API_KEY') || ''
  if (!url || !key) {
    return e.json(503, {
      ok: false,
      erro: 'nao_configurado',
      mensagem: 'Evolution API não configurada — mensagem não enviada (modo Demo).',
    })
  }
  // JSVM: e.request.body é ReadCloser, não função. Use requestInfo().body.
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (_) {
    dados = {}
  }
  const numero = typeof dados.numero === 'string' ? dados.numero.trim() : ''
  const texto = typeof dados.texto === 'string' ? dados.texto.trim() : ''
  if (!numero || !texto) {
    return e.json(400, { ok: false, erro: 'Informe numero e texto.' })
  }
  try {
    const res = $http.send({
      url: url + '/message/sendText/iarx-service-desk',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify({ number: numero, text: texto }),
      timeout: 30,
    })
    if (res.statusCode >= 400) {
      return e.json(502, {
        ok: false,
        erro: 'evolution_erro',
        mensagem: 'A Evolution API recusou o envio (' + res.statusCode + ').',
        detalhe: res.json || {},
      })
    }
    return e.json(200, { ok: true })
  } catch (err) {
    return e.json(502, { ok: false, erro: 'evolution_erro', mensagem: String(err) })
  }
})

// ---------------------------------------------------------------------------
// Rotas de conversas — usadas pelo painel (sessão obrigatória).
// ---------------------------------------------------------------------------

// GET /backend/v1/whatsapp/conversas — lista conversas do banco (modo real).
routerAdd('GET', '/backend/v1/whatsapp/conversas', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  let regs = []
  try {
    regs = $app.findRecordsByFilter('whatsapp_conversas', '', '-ultimaMensagemISO', 300, 0)
  } catch (_) {
    regs = []
  }
  const conversas = regs.map((c) => ({
    id: c.id,
    telefone: c.getString('telefone'),
    contato: c.getString('contato'),
    chamadoNumero: c.getString('chamadoNumero'),
    resolvida: c.getBool('resolvida'),
    notas: c.getString('notas'),
    naoLidas: c.getInt('naoLidas'),
    ultimaMensagemISO: c.getString('ultimaMensagemISO'),
  }))
  return e.json(200, { ok: true, conversas })
})

// GET /backend/v1/whatsapp/conversas/{id} — mensagens de uma conversa.
routerAdd('GET', '/backend/v1/whatsapp/conversas/{id}', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  let msgs = []
  try {
    msgs = $app.findRecordsByFilter(
      'whatsapp_mensagens',
      'conversaId = {:c}',
      '+criadoISO',
      500,
      0,
      { c: e.request.pathValue('id') },
    )
  } catch (_) {
    msgs = []
  }
  const mensagens = msgs.map((m) => ({
    id: m.id,
    autor: m.getString('autor'),
    texto: m.getString('texto'),
    criadoISO: m.getString('criadoISO'),
  }))
  return e.json(200, { ok: true, mensagens })
})

// POST /backend/v1/whatsapp/conversas/{id} — vincular chamado / resolver /
// notas / marcar como lida (zera não lidas).
routerAdd('POST', '/backend/v1/whatsapp/conversas/{id}', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  let conversa
  try {
    conversa = $app.findRecordById('whatsapp_conversas', e.request.pathValue('id'))
  } catch (_) {
    return e.json(404, { ok: false, erro: 'Conversa não encontrada.' })
  }
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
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
  } catch (errSave) {
    return e.json(500, { ok: false, erro: 'Falha ao salvar conversa: ' + errSave })
  }
  return e.json(200, { ok: true })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/webhook — receptor de eventos da Evolution
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  // Autenticação: a Evolution envia a mesma API Key do servidor.
  const key = $os.getenv('EVOLUTION_API_KEY') || ''
  const recebida = e.request.header.get('apikey') || e.request.header.get('X-API-Key') || ''
  if (!key || !recebida || recebida !== key) {
    return e.json(401, { ok: false, erro: 'Webhook não autorizado.' })
  }
  // JSVM: corpo via requestInfo().body (e.request.body é ReadCloser).
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (_) {
    dados = {}
  }
  const evento = String(dados.event || '')
  if (evento.indexOf('messages.upsert') !== 0) {
    return e.json(200, { ok: true, ignorado: evento || '(sem evento)' })
  }
  const chave = (dados.data && dados.data.key) || {}
  const remetenteJid = String(chave.remoteJid || '')
  const deMim = chave.fromMe === true
  if (!remetenteJid || remetenteJid.indexOf('@status') === 0) {
    return e.json(200, { ok: true, ignorado: 'sem remoteJid' })
  }
  const msg = dados.data.message || {}
  const texto =
    msg.conversation ||
    (msg.extendedTextMessage && msg.extendedTextMessage.text) ||
    (msg.imageMessage && msg.imageMessage.caption) ||
    (msg.documentMessage && msg.documentMessage.caption) ||
    ''
  if (!String(texto).trim()) return e.json(200, { ok: true, ignorado: 'sem texto' })

  const telefone = remetenteJid.split('@')[0]
  const agoraISO = new Date().toISOString().slice(0, 19).replace('T', ' ')

  // Garante a conversa (uma por número) e grava a mensagem.
  let conversa = null
  try {
    conversa = $app.findFirstRecordByFilter('whatsapp_conversas', 'telefone = {:t}', {
      t: telefone,
    })
  } catch (_) {
    conversa = null
  }
  if (!conversa) {
    conversa = new Record($app.findCollectionByNameOrId('whatsapp_conversas'))
    conversa.set('telefone', telefone)
    conversa.set('contato', telefone)
    conversa.set('chamadoNumero', '')
    conversa.set('modo', 'real')
    conversa.set('notas', '')
  }
  conversa.set('ultimaMensagemISO', agoraISO)
  if (!deMim) conversa.set('naoLidas', conversa.getInt('naoLidas') + 1)
  try {
    $app.save(conversa)
  } catch (errSave) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar conversa: ' + errSave })
  }
  const m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
  m.set('conversaId', conversa.id)
  m.set('autor', deMim ? 'atendente' : 'cliente')
  m.set('texto', String(texto))
  m.set('evolutionId', String(chave.id || ''))
  m.set('criadoISO', agoraISO)
  try {
    $app.save(m)
  } catch (errMsg) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar mensagem: ' + errMsg })
  }
  return e.json(200, { ok: true, conversaId: conversa.id })
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/webhook-teste — grava mensagem no banco pelo mesmo
// caminho do webhook real (sessão obrigatória). Serve para validar o fluxo de
// persistência sem a instância da Evolution; em modo Demo o painel usa esta
// rota para registrar as respostas do atendente.
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/webhook-teste', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (_) {
    dados = {}
  }
  const telefone = String(dados.telefone || '').trim()
  const texto = String(dados.texto || '').trim()
  const autor = dados.autor === 'atendente' ? 'atendente' : 'cliente'
  if (!telefone || !texto) {
    return e.json(400, { ok: false, erro: 'Informe telefone e texto.' })
  }
  const agoraISO = new Date().toISOString().slice(0, 19).replace('T', ' ')
  let conversa = null
  try {
    conversa = $app.findFirstRecordByFilter('whatsapp_conversas', 'telefone = {:t}', {
      t: telefone,
    })
  } catch (_) {
    conversa = null
  }
  if (!conversa) {
    conversa = new Record($app.findCollectionByNameOrId('whatsapp_conversas'))
    conversa.set('telefone', telefone)
    conversa.set('contato', String(dados.contato || telefone))
    conversa.set('chamadoNumero', '')
    conversa.set('modo', 'demo_bd')
    conversa.set('notas', '')
  }
  conversa.set('ultimaMensagemISO', agoraISO)
  if (autor === 'cliente') conversa.set('naoLidas', conversa.getInt('naoLidas') + 1)
  try {
    $app.save(conversa)
  } catch (errSave) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar conversa: ' + errSave })
  }
  const m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
  m.set('conversaId', conversa.id)
  m.set('autor', autor)
  m.set('texto', texto)
  m.set('evolutionId', '')
  m.set('criadoISO', agoraISO)
  try {
    $app.save(m)
  } catch (errMsg) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar mensagem: ' + errMsg })
  }
  return e.json(200, { ok: true, conversaId: conversa.id })
})
