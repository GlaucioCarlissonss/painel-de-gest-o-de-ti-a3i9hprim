// Rotas que a TELA do WhatsApp usa — criadas em 07/12/2026 porque NÃO existiam.
//
// DEFEITO MEDIDO (07/12):
//   GET /backend/v1/whatsapp/instancias -> 404 "File not found"
//   GET /backend/v1/whatsapp/conversas  -> 404
// Sem /instancias o app não sabe QUAL número conectar, e o botão
// "Conectar WhatsApp" fica desabilitado (title: "Escolha o número antes de
// conectar") mesmo com os segredos gravados.
//
// Segredos lidos aqui são os que REALMENTE existem no app:
//   EVOLUTION_API_URL, EVOLUTION_API_KEY  (gravados em 05/12)
// O hook antigo (whatsapp.pb.js) lê WHATSAPP_EVOLUTION_URL / _KEY, que nunca
// existiram — por isso ele responde "não configurado" sempre.
//
// Não redefinir /status nem /qr aqui: já existem em whatsapp.pb.js e o
// PocketBase recusa rota duplicada (o boot quebra).
//
// JSVM: cada callback roda isolado — nada de helper de topo de arquivo.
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

// POST /conectar — cria a instância se não existir e devolve o estado.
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

// GET /conversas — lista as conversas do banco (o modo demo não é este).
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
