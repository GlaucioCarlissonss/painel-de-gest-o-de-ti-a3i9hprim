// Rotas que a TELA do WhatsApp usa — criadas em 07/12/2026 porque não existiam.
//
// DEFEITO QUE ISSO CORRIGE (medido): a tela chamava
//   /backend/v1/whatsapp/instancias  -> 404 "File not found"
//   /backend/v1/whatsapp/conversas   -> 404
// Sem a lista de instâncias o app não sabe QUAL número conectar; o botão
// "Conectar WhatsApp" depende disso e ficava desabilitado (title: "Escolha o
// número antes de conectar"), mesmo com os segredos da Evolution gravados.
//
// Nomes de segredo lidos aqui são os que REALMENTE existem no app:
//   EVOLUTION_API_URL, EVOLUTION_API_KEY   (gravados 05/12)
// O hook antigo (whatsapp.pb.js) lê WHATSAPP_EVOLUTION_URL/_KEY — que NUNCA
// existiram — e por isso responde "não configurado" sempre.
//
// JSVM do PocketBase: cada callback roda isolado, então nada de helper de topo.
routerAdd('GET', '/backend/v1/whatsapp/instancias', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''

  if (!urlBase || !chave) {
    return e.json(200, {
      ok: false,
      configurado: false,
      mensagem: 'Evolution API não configurada (faltam EVOLUTION_API_URL / EVOLUTION_API_KEY).',
      instancias: [],
    })
  }

  let lista = []
  try {
    const r = $http.send({
      url: urlBase + '/instance/fetchInstances',
      method: 'GET',
      headers: { apikey: chave },
      timeout: 15,
    })
    lista = r.json || []
  } catch (err) {
    return e.json(200, {
      ok: false,
      configurado: true,
      mensagem: 'Sem comunicação com a Evolution: ' + String(err),
      instancias: [],
    })
  }
  if (!Array.isArray(lista)) lista = []

  // A instância PRÓPRIA do app vem primeiro: é a que o botão deve oferecer.
  const propria = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const itens = []
  for (const i of lista) {
    const nome = (i.name || (i.instance && i.instance.instanceName) || '').toString()
    if (!nome) continue
    let estado = (
      i.connectionStatus ||
      (i.instance && i.instance.connectionStatus) ||
      ''
    ).toString()
    if (!estado && i.instance) estado = (i.instance.state || '').toString()
    itens.push({
      instancia: nome,
      cliente_id: '',
      cliente_nome: (i.profileName || nome).toString(),
      propria: nome === propria,
      conectada: estado === 'open',
      estado: estado || 'desconhecido',
    })
  }
  itens.sort((a, b) => (b.propria ? 1 : 0) - (a.propria ? 1 : 0))

  return e.json(200, { ok: true, configurado: true, propria: propria, instancias: itens })
})

// GET /status — mantém contrato antigo (estado: connected|connecting|disconnected)
// lendo os segredos certos e respeitando ?instancia=.
routerAdd('GET', '/backend/v1/whatsapp/status', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  const propria = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const pedida = (e.request.url.query().get('instancia') || propria).toString()

  if (!urlBase || !chave) {
    return e.json(200, {
      ok: true,
      configurado: false,
      estado: 'disconnected',
      mensagem: 'WhatsApp não configurado (Evolution API ausente nos segredos).',
    })
  }
  let dados = null
  try {
    const r = $http.send({
      url: urlBase + '/instance/connectionState/' + encodeURIComponent(pedida),
      method: 'GET',
      headers: { apikey: chave },
      timeout: 15,
    })
    dados = r.json
  } catch (err) {
    return e.json(200, {
      ok: true,
      configurado: true,
      estado: 'disconnected',
      instancia: pedida,
      detalhe: 'Sem comunicação com a Evolution: ' + String(err),
    })
  }
  const inst = (dados && dados.instance) || {}
  const bruto = (inst.state || 'close').toString()
  const estado =
    bruto === 'open' ? 'connected' : bruto === 'connecting' ? 'connecting' : 'disconnected'
  return e.json(200, {
    ok: true,
    configurado: true,
    estado: estado,
    instancia: pedida,
    detalhe: bruto,
  })
})

// POST /conectar — cria a instância se não existir e devolve estado.
routerAdd('POST', '/backend/v1/whatsapp/conectar', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  let corpo = {}
  try {
    corpo = e.requestInfo().body || {}
  } catch (err) {
    corpo = {}
  }
  const instancia = (corpo.instancia || '').toString().trim()
  if (!instancia) return e.json(400, { ok: false, erro: 'Informe a instância.' })
  if (!urlBase || !chave) {
    return e.json(400, { ok: false, erro: 'Evolution API não configurada.' })
  }

  // Já existe? então só confere o estado.
  let existe = null
  try {
    const r = $http.send({
      url: urlBase + '/instance/connectionState/' + encodeURIComponent(instancia),
      method: 'GET',
      headers: { apikey: chave },
      timeout: 15,
    })
    if (r.statusCode === 200) existe = r.json
  } catch (err) {
    existe = null
  }
  if (existe) {
    const inst = existe.instance || {}
    return e.json(200, { ok: true, existe: true, instancia: instancia, estado: inst.state || '' })
  }

  try {
    const r = $http.send({
      url: urlBase + '/instance/create',
      method: 'POST',
      headers: { apikey: chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instanceName: instancia,
        qrcode: true,
        integration: 'WHATSAPP-BAILEYS',
      }),
      timeout: 25,
    })
    return e.json(200, { ok: true, criada: r.statusCode < 300, instancia: instancia })
  } catch (err) {
    return e.json(400, { ok: false, erro: 'Falha criando instância: ' + String(err) })
  }
})

// GET /qrcode — busca o QR de pareamento de UMA instância.
routerAdd('GET', '/backend/v1/whatsapp/qrcode', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  const propria = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  const instancia = (e.request.url.query().get('instancia') || propria).toString()

  if (!urlBase || !chave) {
    return e.json(200, { ok: false, mensagem: 'Evolution API não configurada.' })
  }
  try {
    const r = $http.send({
      url: urlBase + '/instance/connect/' + encodeURIComponent(instancia),
      method: 'GET',
      headers: { apikey: chave },
      timeout: 25,
    })
    const d = r.json || {}
    const base64 = (d.base64 || (d.qrcode && d.qrcode.base64) || '').toString()
    const pairing = (d.pairingCode || (d.qrcode && d.qrcode.pairingCode) || '').toString()
    if (!base64 && !pairing) {
      return e.json(200, {
        ok: false,
        mensagem: 'A Evolution não devolveu QR agora. Tente "Gerar novo QR Code".',
      })
    }
    return e.json(200, { ok: true, qrBase64: base64, pairingCode: pairing, instancia: instancia })
  } catch (err) {
    return e.json(200, { ok: false, mensagem: 'Falha ao buscar o QR: ' + String(err) })
  }
})

// GET /conversas — lista as conversas do banco (não é demo).
routerAdd('GET', '/backend/v1/whatsapp/conversas', (e) => {
  let registros = []
  try {
    registros = $app.findRecordsByFilter('whatsapp_conversas', '', '-ultimaMensagemISO', 200, 0)
  } catch (err) {
    return e.json(200, { ok: true, conversas: [], detalhe: String(err) })
  }
  const conversas = []
  for (const rec of registros) {
    conversas.push({
      id: rec.id,
      telefone: rec.getString('telefone'),
      contato: rec.getString('contato'),
      chamadoNumero: rec.getString('chamadoNumero'),
      resolvida: rec.getBool('resolvida'),
      notas: rec.getString('notas'),
      naoLidas: rec.getInt('naoLidas'),
      ultimaMensagemISO: rec.getString('ultimaMensagemISO'),
      instancia: rec.getString('instancia'),
      cliente_id: rec.getString('cliente_id'),
    })
  }
  return e.json(200, { ok: true, conversas: conversas })
})
