// Alertas de SLA via WhatsApp — cron + rotas admin (JSVM PocketBase v0.36).
// Reaproveita o padrão da Evolution API de whatsapp.pb.js:
//   POST {EVOLUTION_API_URL}/message/sendText/{instancia} com header apikey.
//
// Coleções (migrações 1750000030/31): alertas_sla_config (linha única global)
// e alertas_sla_log (um registro por tentativa de envio — dedup consulta aqui).
//
// JSVM: callbacks rodam em pool isolado — TODOS os helpers são inline dentro de
// cada callback/cron (funções de topo não são visíveis). Corpo JSON via
// e.requestInfo().body. Filtro de findRecordsByFilter vai LITERAL escapado.

/* ============================================================================
 * CRON — avalia chamados a cada 15 min e envia WhatsApps pela Evolution.
 * ==========================================================================*/
cronAdd('alertas_sla_avaliar', '*/15 * * * *', () => {
  // ---- helpers inline (scoping do JSVM) ----
  function listaDeConfig(rec, campo) {
    try {
      const l = JSON.parse(rec.getString(campo) || '[]')
      return Array.isArray(l) ? l : []
    } catch (err) {
      return []
    }
  }
  function agoraSp() {
    // Hora local America/Sao_Paulo a partir do UTC (BRT sem DST: -3h).
    try {
      return new Date(Date.now() - 3 * 3600 * 1000)
    } catch (err) {
      return new Date()
    }
  }
  function dentroDaJanela(agoraSpLocal, janela) {
    const j = String(janela || '').trim()
    if (!j) return true
    const m = j.match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/)
    if (!m) return true
    const [ini, fim] = [m[1], m[2]]
    const h = agoraSpLocal.toISOString().slice(11, 16)
    // Janela normal (ini < fim) ou invertida (cruza a meia-noite).
    return ini <= fim ? h >= ini && h <= fim : h >= ini || h <= fim
  }
  function mensagemDe(chamado, tipo, restante) {
    const numero = String(chamado.getString('numero') || '')
    const cliente = String(chamado.getString('cliente') || '—')
    if (tipo === 'cliente_vencido') {
      return (
        'Olá! Passando para avisar que o atendimento do chamado *' +
        numero +
        '* passou do prazo acordado e, por isso, está sendo priorizado pela nossa equipe agora. Pedimos desculpas pelo transtorno e avisaremos assim que for concluído. — Equipe IARX'
      )
    }
    if (tipo === 'vencido') {
      return (
        '⏰ *Alerta SLA IARX*\nO chamado *' +
        numero +
        '* (' +
        cliente +
        ') passou do prazo de atendimento e está VENCIDO.' +
        (restante ? '\nExcedido em: ' + restante : '') +
        '\nVerifique a fila no painel.'
      )
    }
    return (
      '⚠️ *Alerta SLA IARX*\nO chamado *' +
      numero +
      '* (' +
      cliente +
      ') está EM RISCO: resta pouco tempo do prazo de SLA.' +
      (restante ? '\nTempo restante: ' + restante : '') +
      '\nVerifique a fila no painel.'
    )
  }
  function textoRestante(prazoISO, agoraISO) {
    try {
      const ms = new Date(prazoISO).getTime() - new Date(agoraISO).getTime()
      if (Number.isNaN(ms)) return ''
      const min = Math.abs(Math.round(ms / 60000))
      const h = Math.floor(min / 60)
      const m = min % 60
      const s = (h > 0 ? h + 'h ' : '') + m + 'min'
      return ms < 0 ? s + ' (excedido)' : s
    } catch (err) {
      return ''
    }
  }
  function enviarWhats(numero, texto) {
    // Mesmo padrão do whatsapp.pb.js: POST /message/sendText/{instancia}.
    let url = ''
    let key = ''
    try {
      url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
      key = $os.getenv('EVOLUTION_API_KEY') || ''
    } catch (err) {
      url = ''
      key = ''
    }
    if (!url || !key) {
      return { ok: false, erro: 'secrets Evolution ausentes — nada enviado' }
    }
    let instancia = ''
    try {
      instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
    } catch (err) {
      instancia = 'iarx-service-desk'
    }
    const body = JSON.stringify({
      number: String(numero).replace(/[^0-9]/g, ''),
      textMessage: { text: String(texto || '').slice(0, 4000) },
    })
    let res = null
    try {
      res = $http.send({
        url: url + '/message/sendText/' + instancia,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: body,
        timeout: 30,
      })
    } catch (err) {
      return { ok: false, erro: String(err).slice(0, 380) }
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return { ok: true, erro: '' }
    }
    return {
      ok: false,
      erro: ('HTTP ' + res.statusCode + ' ' + String(res.raw || '')).slice(0, 380),
    }
  }
  function registrar(chamadoRec, tipo, destinatario, mensagem, ok, erroTxt, quandoISO) {
    try {
      const r = new Record($app.findCollectionByNameOrId('alertas_sla_log'))
      r.set('quandoISO', quandoISO)
      r.set('chamado', chamadoRec.id)
      r.set('chamadoNumero', chamadoRec.getString('numero') || '')
      r.set('cliente', chamadoRec.getString('cliente') || '')
      r.set('tipo', tipo === 'teste' ? 'teste' : tipo)
      r.set(
        'destinatario',
        String(destinatario || '')
          .replace(/[^0-9]/g, '')
          .slice(0, 20),
      )
      r.set('mensagem', String(mensagem || '').slice(0, 580))
      r.set('enviado', ok === true)
      r.set('erro', String(erroTxt || '').slice(0, 380))
      $app.save(r)
    } catch (err) {
      console.log('alertas_sla: falha ao registrar envio: ' + err)
    }
  }
  function jaEnviado(chamadoId, tipo, destinatario) {
    // Filtro LITERAL escapado (padrão do JSVM: {:x} não funciona aqui).
    // Valores já sanitizados: id PocketBase, tipo fixo, destinatário só dígitos.
    try {
      const recs = $app.findRecordsByFilter(
        'alertas_sla_log',
        'chamado = "' +
          String(chamadoId).replace(/[^a-z0-9]/gi, '') +
          '" && tipo = "' +
          String(tipo).replace(/[^a-z]/gi, '') +
          '" && destinatario = "' +
          String(destinatario).replace(/[^0-9]/g, '') +
          '" && enviado = true',
        '-quandoISO',
        1,
        0,
      )
      return recs.length > 0
    } catch (err) {
      // Em caso de erro na dedup, assume que já foi enviado (não duplica).
      return true
    }
  }
  function registrarLogDireto(dados) {
    // Registro de log sem chamado associado (teste manual / log direto).
    try {
      const r = new Record($app.findCollectionByNameOrId('alertas_sla_log'))
      r.set('quandoISO', String(dados.quandoISO || '').slice(0, 19))
      r.set('chamado', String(dados.chamado || '(teste)').slice(0, 40))
      r.set('chamadoNumero', String(dados.chamadoNumero || '').slice(0, 20))
      r.set('cliente', String(dados.cliente || '').slice(0, 120))
      r.set('tipo', String(dados.tipo || '').slice(0, 20))
      r.set(
        'destinatario',
        String(dados.destinatario || '')
          .replace(/[^0-9]/g, '')
          .slice(0, 20),
      )
      r.set('mensagem', String(dados.mensagem || '').slice(0, 580))
      r.set('enviado', dados.enviado === true)
      r.set('erro', String(dados.erro || '').slice(0, 380))
      $app.save(r)
    } catch (err) {
      console.log('alertas_sla: falha ao registrar (direto): ' + err)
    }
  }
  function telefoneDoCliente(chamadoRec) {
    // Resolve o telefone a partir do vínculo por ID (clienteId do chamado);
    // fallback pelo nome para chamados antigos sem backfill.
    let cli = null
    const idCli = String(chamadoRec.getString('clienteId') || '').trim()
    if (idCli) {
      try {
        cli = $app.findRecordById('clientes', idCli)
      } catch (err) {
        cli = null
      }
    }
    if (!cli) {
      const nome = String(chamadoRec.getString('cliente') || '').trim()
      if (!nome) return null
      try {
        cli = $app.findFirstRecordByData('clientes', 'nome', nome)
      } catch (err) {
        try {
          const alvos = $app.findRecordsByFilter(
            'clientes',
            'nome ~ "' + nome.replace(/[^0-9A-Za-zÀ-ú .&\-'/()]/g, '') + '"',
            '',
            1,
            0,
          )
          cli = alvos.length > 0 ? alvos[0] : null
        } catch (err2) {
          cli = null
        }
      }
    }
    if (!cli) return null
    const tel = String(cli.getString('contato_telefone') || '').replace(/[^0-9]/g, '')
    if (tel.length < 10 || tel.length > 15) return null
    return tel
  }

  // ---- 1) Segredos: sem eles nada é enviado (nem quebra). ----
  let url = ''
  let key = ''
  try {
    url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    key = $os.getenv('EVOLUTION_API_KEY') || ''
  } catch (err) {
    url = ''
    key = ''
  }
  if (!url || !key) {
    console.log('alertas_sla: segredos Evolution ausentes — cron não envia nada')
    return
  }

  // ---- 2) Config: desativado → nada. ----
  let cfg = null
  try {
    cfg = $app.findFirstRecordByFilter('alertas_sla_config', 'id != ""')
  } catch (err) {
    cfg = null
  }
  if (!cfg || !cfg.getBool('ativo')) {
    console.log('alertas_sla: alertas desativados — cron não envia nada')
    return
  }

  // ---- 3) Janela de horário (America/Sao_Paulo). ----
  const agoraSpLocal = agoraSp()
  if (!dentroDaJanela(agoraSpLocal, cfg.getString('horario'))) {
    console.log('alertas_sla: fora da janela de horário (' + cfg.getString('horario') + ')')
    return
  }

  // ---- 4) Destinatários, tipos e notificação ao cliente. ----
  const dests = listaDeConfig(cfg, 'destinatarios')
    .map(function (d) {
      return String(d || '').replace(/[^0-9]/g, '')
    })
    .filter(function (d) {
      return d.length >= 10 && d.length <= 15
    })
  const tipos = listaDeConfig(cfg, 'tipos')
  const querRisco = tipos.indexOf('risco') !== -1
  const querVencido = tipos.indexOf('vencido') !== -1
  const notificaCliente = cfg.getBool('notificarCliente') === true
  if (dests.length === 0 || (!querRisco && !querVencido && !notificaCliente)) {
    console.log('alertas_sla: sem destinatários válidos ou sem tipos escolhidos — nada a enviar')
    return
  }
  if (notificaCliente && !querVencido) {
    console.log(
      'alertas_sla: notificarCliente ativo, mas o tipo interno "vencido" está desligado — ' +
        'a notificação ao cliente só acompanha chamados avaliados como vencidos',
    )
  }

  // ---- 5) Chamados abertos com prazo: em risco (<20% restante) e vencidos. ----
  const agoraISO = agoraSpLocal.toISOString().slice(0, 19)
  let chamados = []
  try {
    chamados = $app.findRecordsByFilter(
      'chamados',
      'prazoISO != "" && (status = "Aberto" || status = "Em Atendimento" || status = "Escalonado")',
      '',
      200,
      0,
    )
  } catch (err) {
    console.log('alertas_sla: falha ao buscar chamados: ' + err)
    return
  }
  let enviados = 0
  let falhas = 0
  for (const ch of chamados) {
    const prazoISO = String(ch.getString('prazoISO') || '')
    if (!prazoISO) continue
    let prazoMs = 0
    try {
      prazoMs = new Date(prazoISO).getTime()
    } catch (err) {
      continue
    }
    if (Number.isNaN(prazoMs)) continue
    const agoraMs = agoraSpLocal.getTime()
    const vencido = agoraMs > prazoMs
    // Janela de risco = 20% do prazo total (prazo − abertura), mín 2h —
    // mesma fórmula de src/lib/sla.ts / paineis_tv.pb.js.
    let janelaRiscoMs = 2 * 3600 * 1000
    try {
      const abreISO = String(ch.getString('aberturaISO') || '')
      const abreMs = abreISO ? new Date(abreISO).getTime() : 0
      if (!Number.isNaN(abreMs) && abreMs > 0 && prazoMs > abreMs) {
        janelaRiscoMs = Math.max((prazoMs - abreMs) * 0.2, 2 * 3600 * 1000)
      }
    } catch (err) {}
    const emRisco = !vencido && prazoMs - agoraMs <= janelaRiscoMs
    let tipo = ''
    if (vencido) tipo = querVencido ? 'vencido' : ''
    else if (emRisco) tipo = querRisco ? 'risco' : ''

    // Alertas internos (equipe) — comportamento original, intocado.
    if (tipo) {
      const texto = mensagemDe(ch, tipo, textoRestante(prazoISO, agoraISO))
      for (const num of dests) {
        if (jaEnviado(ch.id, tipo, num)) continue
        const r = enviarWhats(num, texto)
        if (r.ok) enviados++
        else falhas++
        registrar(ch, tipo, num, texto, r.ok, r.erro, agoraISO)
      }
    }

    // Notificação ao CLIENTE do chamado vencido (tipo dedicado, dedup própria).
    // Independente dos destinatários internos; mesma janela e switch geral.
    if (vencido && notificaCliente) {
      const numCli = telefoneDoCliente(ch)
      if (numCli) {
        if (!jaEnviado(ch.id, 'cliente_vencido', numCli)) {
          const textoCli = mensagemDe(ch, 'cliente_vencido', '')
          const rc = enviarWhats(numCli, textoCli)
          if (rc.ok) enviados++
          else falhas++
          registrar(ch, 'cliente_vencido', numCli, textoCli, rc.ok, rc.erro, agoraISO)
        }
      } else {
        // Sem número cadastrado (ou cliente não encontrado): pula, sem erro.
        registrarLogDireto({
          quandoISO: agoraISO,
          chamado: ch.id,
          chamadoNumero: ch.getString('numero') || '',
          cliente: ch.getString('cliente') || '',
          tipo: 'cliente_vencido',
          destinatario: '',
          mensagem: '',
          enviado: false,
          erro: 'Sem telefone de WhatsApp cadastrado para o cliente.',
        })
      }
    }
  }
  if (enviados > 0 || falhas > 0) {
    console.log('alertas_sla: rodada concluída — ' + enviados + ' enviados, ' + falhas + ' falhas')
  }
})

/* ============================================================================
 * ROTAS ADMIN — configuração e log (/backend/v1/alertas-sla/*).
 * Coleções sem regras públicas: tudo por aqui, só autenticado admin.
 * ==========================================================================*/

// GET /backend/v1/alertas-sla/config — devolve config + últimos envios (log).
routerAdd('GET', '/backend/v1/alertas-sla/config', (e) => {
  // Helper INLINE (nível de topo não é visível dentro do callback).
  function listaSegura(rec, campo) {
    try {
      const l = JSON.parse(rec.getString(campo) || '[]')
      return Array.isArray(l) ? l : []
    } catch (err) {
      return []
    }
  }
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    return e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
  }
  let cfg = null
  try {
    cfg = $app.findFirstRecordByFilter('alertas_sla_config', 'id != ""')
  } catch (err) {
    cfg = null
  }
  if (!cfg) {
    return e.json(500, { ok: false, erro: 'Configuração de alertas não encontrada.' })
  }
  // Segredos configurados? (só o booleano volta — nunca o valor)
  let segredosOk = false
  try {
    segredosOk = !!($os.getenv('EVOLUTION_API_URL') && $os.getenv('EVOLUTION_API_KEY'))
  } catch (err) {
    segredosOk = false
  }
  // Instância própria do app (a mesma que o cron usa para enviar).
  let instancia = ''
  try {
    instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
  } catch (err) {
    instancia = 'iarx-service-desk'
  }
  // Últimos 50 envios (log visual, mesmo padrão do log de API de /integracoes).
  let recsLog = []
  try {
    recsLog = $app.findRecordsByFilter('alertas_sla_log', '', '-quandoISO', 50, 0)
  } catch (err) {
    recsLog = []
  }
  const envios = []
  for (const r of recsLog) {
    envios.push({
      id: r.id,
      quandoISO: r.getString('quandoISO'),
      chamadoNumero: r.getString('chamadoNumero'),
      cliente: r.getString('cliente'),
      tipo: r.getString('tipo'),
      destinatario: r.getString('destinatario'),
      mensagem: r.getString('mensagem'),
      enviado: r.getBool('enviado'),
      erro: r.getString('erro'),
    })
  }
  return e.json(200, {
    ok: true,
    config: {
      ativo: cfg.getBool('ativo'),
      destinatarios: listaSegura(cfg, 'destinatarios'),
      tipos: listaSegura(cfg, 'tipos'),
      enviarTecnicos: cfg.getBool('enviarTecnicos'),
      notificarCliente: cfg.getBool('notificarCliente') === true,
      horario: cfg.getString('horario'),
    },
    segredosConfigurados: segredosOk,
    instancia: instancia,
    envios: envios,
  })
})

// PUT /backend/v1/alertas-sla/config — grava ativo/destinatarios/tipos/horario.
routerAdd('PUT', '/backend/v1/alertas-sla/config', (e) => {
  // Helpers INLINE (regra de scoping do JSVM).
  function listaSegura(rec, campo) {
    try {
      const l = JSON.parse(rec.getString(campo) || '[]')
      return Array.isArray(l) ? l : []
    } catch (err) {
      return []
    }
  }
  function eE164(d) {
    const n = String(d || '').replace(/[^0-9]/g, '')
    return n.length >= 10 && n.length <= 15 ? n : ''
  }
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    return e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
  }
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (err) {
    dados = {}
  }
  let cfg = null
  try {
    cfg = $app.findFirstRecordByFilter('alertas_sla_config', 'id != ""')
  } catch (err) {
    cfg = null
  }
  if (!cfg) {
    return e.json(500, { ok: false, erro: 'Configuração de alertas não encontrada.' })
  }
  if (typeof dados.ativo !== 'boolean') {
    return e.json(400, { ok: false, erro: 'Envie { ativo: true|false }.' })
  }
  // Destinatários: array de números E.164 válidos (sem + ; números crus).
  const dests = []
  if (Array.isArray(dados.destinatarios)) {
    for (const d of dados.destinatarios) {
      const n = eE164(d)
      if (!n) {
        return e.json(400, {
          ok: false,
          erro:
            'Número de WhatsApp inválido: "' + String(d).slice(0, 20) + '". Use DDI+DDD+número.',
        })
      }
      if (dests.indexOf(n) === -1) dests.push(n)
    }
  }
  // Tipos: subconjunto de risco/vencido.
  const tiposOk = []
  if (Array.isArray(dados.tipos)) {
    for (const t of dados.tipos) {
      const v = String(t || '').trim()
      if ((v === 'risco' || v === 'vencido') && tiposOk.indexOf(v) === -1) tiposOk.push(v)
    }
  }
  // Horário: vazio ou "HH:MM-HH:MM".
  const horario = String(dados.horario || '').trim()
  if (horario && !/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(horario)) {
    return e.json(400, {
      ok: false,
      erro: 'Janela de horário inválida (use HH:MM-HH:MM ou vazio).',
    })
  }
  cfg.set('ativo', dados.ativo === true)
  cfg.set('destinatarios', JSON.stringify(dests))
  cfg.set('tipos', JSON.stringify(tiposOk))
  cfg.set('notificarCliente', dados.notificarCliente === true)
  cfg.set('horario', horario)
  try {
    $app.save(cfg)
  } catch (err) {
    return e.json(400, { ok: false, erro: 'Falha ao salvar a configuração: ' + err })
  }
  return e.json(200, {
    ok: true,
    config: {
      ativo: cfg.getBool('ativo'),
      destinatarios: listaSegura(cfg, 'destinatarios'),
      tipos: listaSegura(cfg, 'tipos'),
      enviarTecnicos: cfg.getBool('enviarTecnicos'),
      notificarCliente: cfg.getBool('notificarCliente') === true,
      horario: cfg.getString('horario'),
    },
  })
})

// POST /backend/v1/alertas-sla/teste — envia mensagem de teste AGORA ao número
// dado (bypassa dedup/janela, grava no log com tipo "teste").
routerAdd('POST', '/backend/v1/alertas-sla/teste', (e) => {
  function eE164(d) {
    const n = String(d || '').replace(/[^0-9]/g, '')
    return n.length >= 10 && n.length <= 15 ? n : ''
  }
  function enviarWhatsTeste(numero, texto) {
    let url = ''
    let key = ''
    try {
      url = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
      key = $os.getenv('EVOLUTION_API_KEY') || ''
    } catch (err) {
      url = ''
      key = ''
    }
    if (!url || !key) {
      return {
        ok: false,
        erro: 'Segredos EVOLUTION_API_URL/EVOLUTION_API_KEY ausentes no servidor.',
      }
    }
    let instancia = ''
    try {
      instancia = $os.getenv('WHATSAPP_INSTANCIA_PROPRIA') || 'iarx-service-desk'
    } catch (err) {
      instancia = 'iarx-service-desk'
    }
    try {
      const res = $http.send({
        url: url + '/message/sendText/' + instancia,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: JSON.stringify({
          number: numero,
          textMessage: { text: String(texto || '').slice(0, 4000) },
        }),
        timeout: 30,
      })
      if (res.statusCode >= 200 && res.statusCode < 300) return { ok: true, erro: '' }
      return {
        ok: false,
        erro: ('HTTP ' + res.statusCode + ' ' + String(res.raw || '')).slice(0, 380),
      }
    } catch (err) {
      return { ok: false, erro: String(err).slice(0, 380) }
    }
  }
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    return e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
  }
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (err) {
    dados = {}
  }
  const numero = eE164(dados.numero || '')
  if (!numero) {
    return e.json(400, {
      ok: false,
      erro: 'Número inválido (use DDI+DDD+número, ex.: 5511999998888).',
    })
  }
  const mensagem =
    '🧪 *Teste de alerta SLA IARX*\nSe você recebeu esta mensagem, o canal de alertas de SLA está funcionando.'
  const r = enviarWhatsTeste(numero, mensagem)
  try {
    const logRec = new Record($app.findCollectionByNameOrId('alertas_sla_log'))
    logRec.set('quandoISO', new Date().toISOString().slice(0, 19))
    logRec.set('chamado', '(teste)')
    logRec.set('chamadoNumero', '')
    logRec.set('cliente', 'Teste manual')
    logRec.set('tipo', 'teste')
    logRec.set('destinatario', numero)
    logRec.set('mensagem', mensagem)
    logRec.set('enviado', r.ok === true)
    logRec.set('erro', String(r.erro || '').slice(0, 380))
    $app.save(logRec)
  } catch (err) {
    console.log('alertas_sla (teste): falha ao registrar: ' + err)
  }
  return e.json(200, {
    ok: r.ok,
    erro: r.erro || undefined,
    mensagem: r.ok ? 'Mensagem de teste enviada para ' + numero + '.' : undefined,
  })
})
