/// Módulo WhatsApp — Evolution API por CLIENTE.
///
/// Correções de 05/12/2026 (pedido da DONA / Glaucio):
///   1. ENTRADA e SAÍDA são gravadas. A Evolution emite `messages.upsert` para
///      o que entra e `send.message` para o que sai pela API — antes o hook
///      descartava `send.message` e o envio do painel nunca aparecia na conversa.
///   2. NÚMERO NÃO VINCULADO NÃO PROCESSA. O dono da instância vem de
///      `clientes.whatsapp_instancia`. Sem cliente: 200 {ignorado:"instancia sem
///      cliente"} — 200 para a Evolution não reenviar em loop. Única exceção: a
///      instância PRÓPRIA do app (secret WHATSAPP_INSTANCIA_PROPRIA, padrão
///      'iarx-service-desk'), que é o canal interno do desk e não pertence a
///      registro de cliente nenhum.
///   3. SEM FALLBACK SILENCIOSO. Nenhuma rota inventa instância: sem
///      `instancia`/`clienteId` válido responde 400 com o motivo — para um app
///      nunca enviar pelo número do outro.
///
/// Rotas:
///   GET  /backend/v1/whatsapp/status            (sessão)  ?instancia=
///   POST /backend/v1/whatsapp/conectar          (sessão)  {instancia} | {clienteId}
///   GET  /backend/v1/whatsapp/qrcode            (sessão)  ?instancia=
///   POST /backend/v1/whatsapp/enviar            (sessão)  {numero,texto,instancia|clienteId}
///   GET  /backend/v1/whatsapp/conversas         (sessão)  ?instancia=
///   GET  /backend/v1/whatsapp/conversas/{id}    (sessão)
///   POST /backend/v1/whatsapp/conversas/{id}    (sessão)
///   POST /backend/v1/whatsapp/webhook-teste     (sessão)
///   POST /backend/v1/whatsapp/webhook           (Evolution: header apikey)
///   POST /backend/v1/whatsapp/registrar-webhook (sessão)
///   GET  /backend/v1/whatsapp/instancias        (sessão)  inventário
///
/// JSVM: callbacks em pool separado — nenhuma função de topo. Corpo via
/// e.requestInfo().body. Segredos só por $os.getenv. Filtro de
/// findRecordsByFilter vai LITERAL e escapado (parâmetro {:x} não funciona aqui).

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/webhook — recebe a Evolution (público, apikey)
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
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

  // 1) ENTRADA (messages.upsert) e SAÍDA (send.message) são aceitas.
  //    A Evolution manda minúsculo no corpo; normalizo caixa e . / _
  var evento = String(dados.event || '')
    .trim()
    .toLowerCase()
  var ehEnvio =
    evento === 'send.message' || evento === 'send_message' || evento === 'send.message.update'
  var ehEntrada = evento === 'messages.upsert' || evento === 'messages_upsert'
  if (!ehEntrada && !ehEnvio) {
    return e.json(200, { ok: true, ignorado: evento || '(sem evento)' })
  }

  // 3) A instância vem SEMPRE do evento. Nunca há valor padrão: um evento sem
  //    instância não tem dono e por isso não é gravado.
  var instancia = String(dados.instance || dados.instanceName || '').replace(/[^A-Za-z0-9_-]/g, '')
  if (!instancia) {
    return e.json(200, { ok: true, ignorado: 'evento sem instancia' })
  }

  // 2) Dono da instância: cliente vinculado, ou a instância própria do app.
  var clienteId = ''
  try {
    var cls = $app.findRecordsByFilter(
      'clientes',
      'whatsapp_instancia = "' + instancia + '"',
      '',
      1,
      0,
    )
    if (cls.length > 0) clienteId = cls[0].id
  } catch (_) {}
  var propria = ''
  try {
    propria = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  } catch (_) {
    propria = 'iarx-service-desk'
  }
  if (!clienteId && instancia !== propria) {
    return e.json(200, { ok: true, ignorado: 'instancia sem cliente', instancia: instancia })
  }

  var k = (dados.data && dados.data.key) || {}
  var remetente = String(k.remoteJid || '')
  if (!remetente || remetente.indexOf('@g.us') > 0 || remetente.indexOf('@status') === 0) {
    return e.json(200, { ok: true, ignorado: 'grupo ou status', instancia: instancia })
  }
  var deMim = k.fromMe === true

  // 4) QUEM PODE ENTRAR: mensagem de terceiro só vale se o número estiver
  // autorizado na instância. Sem esta trava, qualquer pessoa que escreve no
  // número vira lançamento (provado em 06/12: a auto-resposta de uma igreja
  // criou despesa de R$ 1,00 na conta do dono).
  // Autorizado = o próprio titular (fromMe) ou telefone da lista do secret
  // WHATSAPP_TELEFONES_PERMITIDOS ("5583...,5584...").
  var telefoneEntrada = String(k.remoteJid || '').split('@')[0]
  if (!deMim) {
    var permitidos = ''
    try {
      permitidos = $os.getenv('WHATSAPP_TELEFONES_PERMITIDOS') || ''
    } catch (_) {
      permitidos = ''
    }
    var naLista = false
    var partesLista = permitidos.split(',')
    for (var pl = 0; pl < partesLista.length; pl++) {
      var soDigitos = String(partesLista[pl]).replace(/[^0-9]/g, '')
      if (soDigitos !== '' && soDigitos === telefoneEntrada) naLista = true
    }
    if (!naLista) {
      return e.json(200, {
        ok: true,
        ignorado: 'numero nao autorizado',
        instancia: instancia,
        telefone: telefoneEntrada,
      })
    }
  }

  var msg = (dados.data && dados.data.message) || {}
  var texto = msg.conversation || ''
  if (!texto && msg.extendedTextMessage) texto = msg.extendedTextMessage.text || ''
  if (!texto && msg.imageMessage) texto = msg.imageMessage.caption || '[foto]'
  if (!texto && msg.documentMessage) texto = msg.documentMessage.caption || '[documento]'
  if (!texto && msg.audioMessage) texto = '[áudio]'
  if (!texto && msg.videoMessage) texto = msg.videoMessage.caption || '[vídeo]'
  if (!texto && msg.stickerMessage) texto = '[figurinha]'
  texto = String(texto)
  if (texto === '') return e.json(200, { ok: true, ignorado: 'sem conteúdo', instancia: instancia })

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

  // Dedup: a mesma mensagem pode chegar por messages.upsert E por send.message
  // (o /enviar grava na resposta e depois a Evolution confirma pelo webhook).
  var evolutionId = String(k.id || '').replace(/[^A-Za-z0-9_.:\-]/g, '')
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
        console.log(
          'whatsapp: REENTREGA evento=' + evento + ' instancia=' + instancia + ' id=' + evolutionId,
        )
        return e.json(200, { ok: true, duplicado: true, evento: evento, id: dup[0].id })
      }
    } catch (_) {}
  }

  var telefone = remetente.split('@')[0]

  // Conversa por (instancia, telefone): o mesmo telefone em dois números não se mistura.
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
  conversa.set('instancia', instancia)
  conversa.set('ultimaMensagemISO', criadoISO)
  if (clienteId) conversa.set('cliente_id', clienteId)
  // Só mensagem que ENTRA conta como não lida.
  if (ehEntrada && !deMim) conversa.set('naoLidas', conversa.getInt('naoLidas') + 1)
  try {
    $app.save(conversa)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'Falha ao gravar conversa: ' + String(err) })
  }

  var m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
  m.set('conversaId', conversa.id)
  // Saída pela API é sempre do atendente; entrada pode ser do próprio celular
  // (fromMe=true num messages.upsert), e nesse caso também é do atendente.
  m.set('autor', ehEnvio || deMim ? 'atendente' : 'cliente')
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
  return e.json(200, {
    ok: true,
    evento: evento,
    conversaId: conversa.id,
    instancia: instancia,
    autor: m.getString('autor'),
    id: m.id,
  })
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
  // Leitura aceita o padrão do app (é diagnóstico, não envia nada), mas a
  // instância consultada volta na resposta — a tela nunca fica no escuro.
  var instancia = String(e.request.url.query().get('instancia') || '').replace(
    /[^A-Za-z0-9_-]/g,
    '',
  )
  if (!instancia) {
    try {
      instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
    } catch (_) {
      instancia = 'iarx-service-desk'
    }
  }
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
      instancia: instancia,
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
  // 3) Sem fallback: a instância tem de ser pedida.
  var instancia = String(corpo.instancia || '').replace(/[^A-Za-z0-9_-]/g, '')
  if (!instancia && corpo.clienteId) {
    try {
      instancia = $app
        .findRecordById('clientes', String(corpo.clienteId))
        .getString('whatsapp_instancia')
        .replace(/[^A-Za-z0-9_-]/g, '')
    } catch (_) {}
  }
  if (!instancia) {
    return e.json(400, {
      ok: false,
      erro: 'instancia_obrigatoria',
      mensagem: 'Informe a instância (ou um cliente com whatsapp_instancia).',
    })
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
        events: ['MESSAGES_UPSERT', 'SEND_MESSAGE'],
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
  // 3) Sem fallback: parear a instância errada é caro.
  var instancia = String(e.request.url.query().get('instancia') || '').replace(
    /[^A-Za-z0-9_-]/g,
    '',
  )
  if (!instancia) {
    return e.json(400, {
      ok: false,
      erro: 'instancia_obrigatoria',
      mensagem: 'Informe ?instancia= para gerar o QR Code.',
    })
  }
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
      instancia: instancia,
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
// Envia pela instância informada E GRAVA a mensagem na conversa. A gravação aqui
// faz a mensagem aparecer no painel mesmo se a Evolution não emitir
// send.message; se emitir, a dedup por evolutionId descarta a segunda.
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

  // 3) Sem fallback silencioso: a instância vem do pedido (ou do cliente).
  var instancia = String(dados.instancia || '').replace(/[^A-Za-z0-9_-]/g, '')
  var clienteId = ''
  if (!instancia && dados.clienteId) {
    try {
      var cli = $app.findRecordById('clientes', String(dados.clienteId))
      instancia = cli.getString('whatsapp_instancia').replace(/[^A-Za-z0-9_-]/g, '')
      if (instancia) clienteId = cli.id
    } catch (_) {}
  }
  if (!instancia) {
    // Sem instância pedida: descobre pela CONVERSA deste número. Não é fallback
    // fixo — é resolução pelo dono do dado. Só aceita se for INEQUÍVOCO (uma
    // única instância para o telefone); ambíguo = erro explícito.
    var achadas = []
    try {
      achadas = $app.findRecordsByFilter(
        'whatsapp_conversas',
        'telefone = "' + numero.replace(/\D/g, '') + '"',
        '',
        10,
        0,
      )
    } catch (_) {}
    var distintas = {}
    for (var ia = 0; ia < achadas.length; ia++) {
      var iv = achadas[ia].getString('instancia')
      if (iv) distintas[iv] = true
    }
    var nomes = Object.keys(distintas)
    if (nomes.length === 1) {
      instancia = nomes[0].replace(/[^A-Za-z0-9_-]/g, '')
    } else if (nomes.length > 1) {
      return e.json(400, {
        ok: false,
        erro: 'instancia_ambigua',
        mensagem:
          'Este número fala com mais de um WhatsApp (' +
          nomes.join(', ') +
          '). Escolha por qual enviar.',
        opcoes: nomes,
      })
    } else {
      return e.json(400, {
        ok: false,
        erro: 'instancia_obrigatoria',
        mensagem:
          'Este número ainda não tem conversa em nenhum WhatsApp: informe a instância de saída.',
      })
    }
  }
  // A instância tem de ter dono: cliente vinculado ou a própria do app.
  if (!clienteId) {
    try {
      var dono = $app.findRecordsByFilter(
        'clientes',
        'whatsapp_instancia = "' + instancia + '"',
        '',
        1,
        0,
      )
      if (dono.length > 0) clienteId = dono[0].id
    } catch (_) {}
  }
  var propria = ''
  try {
    propria = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  } catch (_) {
    propria = 'iarx-service-desk'
  }
  if (!clienteId && instancia !== propria) {
    return e.json(400, {
      ok: false,
      erro: 'instancia_sem_cliente',
      mensagem: 'A instância "' + instancia + '" não está vinculada a nenhum cliente.',
    })
  }

  var enviado = null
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
    enviado = res.json || {}
  } catch (err) {
    return e.json(502, {
      ok: false,
      erro: 'evolution_erro',
      instancia: instancia,
      mensagem: String(err),
    })
  }

  // ---- Gravação local (defeito 1: enviar pelo app não gravava) ----
  var gravacao = { gravada: false, motivo: '' }
  try {
    var telefone = numero.replace(/\D/g, '')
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
        'instancia = "' + instancia + '" && telefone = "' + telefone + '"',
        '',
        1,
        0,
      )
      if (achadas.length > 0) conversa = achadas[0]
    } catch (_) {}
    if (!conversa) {
      conversa = new Record($app.findCollectionByNameOrId('whatsapp_conversas'))
      conversa.set('telefone', telefone)
      conversa.set('contato', telefone)
      conversa.set('chamadoNumero', '')
      conversa.set('modo', 'real')
      conversa.set('notas', '')
      conversa.set('naoLidas', 0)
    }
    conversa.set('instancia', instancia)
    conversa.set('ultimaMensagemISO', criadoISO)
    if (clienteId) conversa.set('cliente_id', clienteId)
    $app.save(conversa)

    var evolutionId = String(
      (enviado && enviado.key && enviado.key.id) || (enviado && enviado.id) || '',
    ).replace(/[^A-Za-z0-9_.:\-]/g, '')
    if (evolutionId) {
      try {
        var ja = $app.findRecordsByFilter(
          'whatsapp_mensagens',
          'evolutionId = "' + evolutionId + '"',
          '',
          1,
          0,
        )
        if (ja.length > 0) {
          gravacao = { gravada: true, motivo: 'ja_gravada_pelo_webhook', id: ja[0].id }
        }
      } catch (_) {}
    }
    if (!gravacao.gravada) {
      var m = new Record($app.findCollectionByNameOrId('whatsapp_mensagens'))
      m.set('conversaId', conversa.id)
      m.set('autor', 'atendente')
      m.set('texto', texto)
      m.set('evolutionId', evolutionId)
      m.set('criadoISO', criadoISO)
      m.set('instancia', instancia)
      $app.save(m)
      gravacao = { gravada: true, id: m.id }
    }
  } catch (err) {
    // Enviou de verdade: não transformo em erro de envio.
    gravacao = { gravada: false, motivo: String(err) }
  }

  return e.json(200, {
    ok: true,
    instancia: instancia,
    cliente_id: clienteId,
    gravada: gravacao.gravada,
    conversa: gravacao.gravada ? 'mensagem registrada na conversa' : 'enviada, mas não registrada',
    detalhe_gravacao: gravacao.gravada ? undefined : gravacao.motivo,
  })
})

// ---------------------------------------------------------------------------
// Conversas (sessão)
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/conversas', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão expirada — entre novamente.' })
  }
  var filtro = ''
  var instancia = String(e.request.url.query().get('instancia') || '').replace(
    /[^A-Za-z0-9_-]/g,
    '',
  )
  if (instancia) filtro = 'instancia = "' + instancia + '"'
  var regs = []
  try {
    regs = $app.findRecordsByFilter('whatsapp_conversas', filtro, '-ultimaMensagemISO', 300, 0)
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
  return e.json(200, { ok: true, instancia: instancia || null, conversas: conversas })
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
  // Permite fixar de qual número esta conversa é respondida.
  if (typeof dados.instancia === 'string' && dados.instancia.trim())
    conversa.set('instancia', dados.instancia.trim().replace(/[^A-Za-z0-9_-]/g, ''))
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
  var instancia = String(dados.instancia || 'demo').replace(/[^A-Za-z0-9_-]/g, '') || 'demo'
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
      'instancia = "' + instancia + '" && telefone = "' + telefone + '"',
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
// POST /backend/v1/whatsapp/registrar-webhook (sessão)
// Aponta o webhook de uma instância para uma URL/chave escolhidas. Sempre
// registra MESSAGES_UPSERT + SEND_MESSAGE: só entrada fazia o envio do painel
// desaparecer.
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
  // A chave de destino NUNCA vem do corpo: sai do secret do próprio projeto.
  var chaveDestino = ''
  try {
    var nomeSecret = String(dados.secret || 'EVOLUTION_WEBHOOK_KEY')
    chaveDestino = $os.getenv(nomeSecret) || ''
  } catch (_) {}
  if (!chaveDestino) {
    return e.json(503, { ok: false, erro: 'secret_ausente' })
  }
  var eventos =
    Array.isArray(dados.eventos) && dados.eventos.length > 0
      ? dados.eventos
      : ['MESSAGES_UPSERT', 'SEND_MESSAGE']
  // A Evolution v2.3.x espera o corpo ANINHADO em `webhook` (medido: plano dá 400).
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
// GET /backend/v1/whatsapp/instancias (sessão) — inventário de instâncias
// Devolve a lista que a tela usa para ESCOLHER de qual número falar, e a
// instância própria do app (canal interno do desk, sem cliente).
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/instancias', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var propria = ''
  try {
    propria = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  } catch (_) {
    propria = 'iarx-service-desk'
  }
  if (!propria) propria = 'iarx-service-desk'

  var clientes = []
  var disponiveis = []
  var vistos = {}
  try {
    var cs = $app.findRecordsByFilter('clientes', '', 'nome', 200, 0)
    for (var i = 0; i < cs.length; i++) {
      var inst = cs[i].getString('whatsapp_instancia')
      clientes.push({ id: cs[i].id, nome: cs[i].getString('nome'), whatsapp_instancia: inst })
      if (inst && !vistos[inst]) {
        vistos[inst] = true
        disponiveis.push({
          instancia: inst,
          cliente_id: cs[i].id,
          cliente_nome: cs[i].getString('nome'),
          propria: inst === propria,
        })
      }
    }
  } catch (_) {}
  if (!vistos[propria]) {
    disponiveis.push({
      instancia: propria,
      cliente_id: '',
      cliente_nome: '',
      propria: true,
    })
  }
  var porInstancia = {}
  try {
    var convs = $app.findRecordsByFilter('whatsapp_conversas', '', '-ultimaMensagemISO', 500, 0)
    for (var j = 0; j < convs.length; j++) {
      var inst2 = convs[j].getString('instancia') || '(antigas sem instância)'
      porInstancia[inst2] = (porInstancia[inst2] || 0) + 1
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    propria: propria,
    clientes: clientes,
    disponiveis: disponiveis,
    conversas_por_instancia: porInstancia,
  })
})
