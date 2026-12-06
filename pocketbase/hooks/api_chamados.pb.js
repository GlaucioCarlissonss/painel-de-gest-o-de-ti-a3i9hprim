// Módulo de Integração API — endpoint real sob /backend/v1/ para automações
// (N8N etc.) fazerem CRUD de chamados autenticado por X-API-Key.
//
// Formato das requisições
// ----------------------
// Base:      {URL_DO_BACKEND}/backend/v1/api/chamados
// Auth:      header X-API-Key: <chave criada na tela /integracoes>
// GET        /backend/v1/api/chamados                 → lista chamados
//            ?status=Aberto&cliente=Acme&limite=50    → filtros opcionais
//            ?clienteId={id}                          → filtro pelo vínculo por ID
// GET        /backend/v1/api/chamados/{id}            → um chamado
// POST       /backend/v1/api/chamados                 → cria chamado
// PUT/PATCH  /backend/v1/api/chamados/{id}            → atualiza chamado
// DELETE     /backend/v1/api/chamados/{id}            → exclui chamado
//
// Corpo (POST — obrigatório: cliente OU clienteId; opcionais: descricao, tipo,
// prioridade, status, equipamento, tecnico, slaHoras):
//   { "clienteId": "abc123", "descricao": "Impressora parou" }   ← preferido
//   { "cliente": "Acme Ltda", "descricao": "Impressora parou" }  ← compatível
// Quando só vem o nome, o cliente é resolvido no cadastro `clientes` e gravado
// também em clienteId (vínculo por ID). O campo `cliente` segue gravado por
// compatibilidade (telas e hooks antigos o exibem).
// Corpo (PUT — qualquer campo do chamado; cliente resolve para clienteId):
//   { "status": "Resolvido", "tecnico": "Ana" }
//
// Respostas JSON padronizadas: { ok: true, ... } ou { ok: false, erro }.
// Toda chamada (ok ou 401/4xx) é registrada em log_api com payload resumido.
//
// O endpoint roda com privilégios de superuser; o acesso é validado AQUI:
// a chave precisa existir, estar ativa e bater com o hash sha256. As coleções
// chaves_api e log_api têm regras null (só superuser/backend).
//
// NOTA (JSVM): o deploy exige lógica inline nos callbacks — os helpers vêm
// duplicados dentro de cada rota de propósito.

routerAdd('GET', '/backend/v1/api/chamados', (e) => {
  const log = { chaveNome: '', metodo: e.request.method, rota: e.request.url.path, payload: '' }
  const falhar = (status, msg) => responder({ ok: false, erro: msg }, status)
  const responder = (corpo, status) => {
    e.json(status, corpo)
    try {
      const r = new Record($app.findCollectionByNameOrId('log_api'))
      r.set('chaveNome', log.chaveNome || '—')
      r.set('metodo', log.metodo)
      r.set('rota', log.rota)
      r.set('status', status)
      r.set('payloadResumido', String(log.payload || '').slice(0, 480))
      r.set('resposta', String(corpo && corpo.erro ? corpo.erro : 'ok').slice(0, 280))
      $app.save(r)
    } catch (err) {
      console.log('log_api: falha ao registrar: ' + err)
    }
  }
  const resumir = (rec) => {
    let clienteNome = rec.getString('cliente')
    if (!clienteNome && rec.getString('clienteId')) {
      try {
        clienteNome = $app.findRecordById('clientes', rec.getString('clienteId')).getString('nome')
      } catch (err) {
        clienteNome = ''
      }
    }
    return {
      id: rec.id,
      numero: rec.getString('numero'),
      cliente: clienteNome,
      clienteId: rec.getString('clienteId'),
      tipo: rec.getString('tipo'),
      prioridade: rec.getString('prioridade'),
      status: rec.getString('status'),
      aberturaISO: rec.getString('aberturaISO'),
      prazoISO: rec.getString('prazoISO'),
      descricao: rec.getString('descricao'),
      tecnico: rec.getString('tecnico'),
    }
  }

  // valida X-API-Key
  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return falhar(401, 'Informe o header X-API-Key.')
  let registros
  try {
    registros = $app.findRecordsByFilter(
      'chaves_api',
      'prefixo = {:p} && ativo = true',
      '',
      10,
      0,
      {
        p: recebida.slice(0, 8),
      },
    )
  } catch (err) {
    return falhar(500, 'Erro validando chave.')
  }
  let nomeChave = ''
  for (const rec of registros) {
    if (rec.getString('chaveHash') === $security.sha256(recebida)) {
      nomeChave = rec.getString('nome')
      rec.set('ultimoUso', new Date().toISOString())
      $app.save(rec)
    }
  }
  if (!nomeChave) return falhar(401, 'Chave de API inválida ou revogada.')
  log.chaveNome = nomeChave

  const q = e.request.url.query()
  const filtros = []
  const params = {}
  const mapa = { status: 'status', cliente: 'cliente', prioridade: 'prioridade', tipo: 'tipo' }
  for (const qs in mapa) {
    const v = q.get(qs)
    if (v) {
      filtros.push(mapa[qs] + ' = {:' + qs + '}')
      params[qs] = v
    }
  }
  const clienteIdFiltro = q.get('clienteId')
  if (clienteIdFiltro) {
    filtros.push('clienteId = {:clienteId}')
    params.clienteId = clienteIdFiltro
  }
  const limite = Math.min(Number(q.get('limite') || 50) || 50, 200)
  let encontrados
  try {
    encontrados = $app.findRecordsByFilter(
      'chamados',
      filtros.join(' && '),
      '-aberturaISO',
      limite,
      0,
      params,
    )
  } catch (err) {
    return falhar(400, 'Filtro inválido: ' + err)
  }
  const chamados = []
  for (const rec of encontrados) chamados.push(resumir(rec))
  responder({ ok: true, total: chamados.length, chamados: chamados }, 200)
})

routerAdd('GET', '/backend/v1/api/chamados/{id}', (e) => {
  const log = { chaveNome: '', metodo: e.request.method, rota: e.request.url.path, payload: '' }
  const falhar = (status, msg) => responder({ ok: false, erro: msg }, status)
  const responder = (corpo, status) => {
    e.json(status, corpo)
    try {
      const r = new Record($app.findCollectionByNameOrId('log_api'))
      r.set('chaveNome', log.chaveNome || '—')
      r.set('metodo', log.metodo)
      r.set('rota', log.rota)
      r.set('status', status)
      r.set('payloadResumido', String(log.payload || '').slice(0, 480))
      r.set('resposta', String(corpo && corpo.erro ? corpo.erro : 'ok').slice(0, 280))
      $app.save(r)
    } catch (err) {
      console.log('log_api: falha ao registrar: ' + err)
    }
  }
  const resumir = (rec) => {
    let clienteNome = rec.getString('cliente')
    if (!clienteNome && rec.getString('clienteId')) {
      try {
        clienteNome = $app.findRecordById('clientes', rec.getString('clienteId')).getString('nome')
      } catch (err) {
        clienteNome = ''
      }
    }
    return {
      id: rec.id,
      numero: rec.getString('numero'),
      cliente: clienteNome,
      clienteId: rec.getString('clienteId'),
      tipo: rec.getString('tipo'),
      prioridade: rec.getString('prioridade'),
      status: rec.getString('status'),
      aberturaISO: rec.getString('aberturaISO'),
      prazoISO: rec.getString('prazoISO'),
      descricao: rec.getString('descricao'),
      tecnico: rec.getString('tecnico'),
    }
  }

  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return falhar(401, 'Informe o header X-API-Key.')
  let registros
  try {
    registros = $app.findRecordsByFilter(
      'chaves_api',
      'prefixo = {:p} && ativo = true',
      '',
      10,
      0,
      {
        p: recebida.slice(0, 8),
      },
    )
  } catch (err) {
    return falhar(500, 'Erro validando chave.')
  }
  let nomeChave = ''
  for (const rec of registros) {
    if (rec.getString('chaveHash') === $security.sha256(recebida)) {
      nomeChave = rec.getString('nome')
      rec.set('ultimoUso', new Date().toISOString())
      $app.save(rec)
    }
  }
  if (!nomeChave) return falhar(401, 'Chave de API inválida ou revogada.')
  log.chaveNome = nomeChave

  let rec
  try {
    rec = $app.findRecordById('chamados', e.request.pathValue('id'))
  } catch (err) {
    return falhar(404, 'Chamado não encontrado.')
  }
  responder({ ok: true, chamado: resumir(rec) }, 200)
})

routerAdd('POST', '/backend/v1/api/chamados', (e) => {
  const log = { chaveNome: '', metodo: e.request.method, rota: e.request.url.path, payload: '' }
  const falhar = (status, msg) => responder({ ok: false, erro: msg }, status)
  const responder = (corpo, status) => {
    e.json(status, corpo)
    try {
      const r = new Record($app.findCollectionByNameOrId('log_api'))
      r.set('chaveNome', log.chaveNome || '—')
      r.set('metodo', log.metodo)
      r.set('rota', log.rota)
      r.set('status', status)
      r.set('payloadResumido', String(log.payload || '').slice(0, 480))
      r.set('resposta', String(corpo && corpo.erro ? corpo.erro : 'ok').slice(0, 280))
      $app.save(r)
    } catch (err) {
      console.log('log_api: falha ao registrar: ' + err)
    }
  }
  const resumir = (rec) => {
    let clienteNome = rec.getString('cliente')
    if (!clienteNome && rec.getString('clienteId')) {
      try {
        clienteNome = $app.findRecordById('clientes', rec.getString('clienteId')).getString('nome')
      } catch (err) {
        clienteNome = ''
      }
    }
    return {
      id: rec.id,
      numero: rec.getString('numero'),
      cliente: clienteNome,
      clienteId: rec.getString('clienteId'),
      tipo: rec.getString('tipo'),
      prioridade: rec.getString('prioridade'),
      status: rec.getString('status'),
      aberturaISO: rec.getString('aberturaISO'),
      prazoISO: rec.getString('prazoISO'),
      descricao: rec.getString('descricao'),
      tecnico: rec.getString('tecnico'),
    }
  }

  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return falhar(401, 'Informe o header X-API-Key.')
  let registros
  try {
    registros = $app.findRecordsByFilter(
      'chaves_api',
      'prefixo = {:p} && ativo = true',
      '',
      10,
      0,
      {
        p: recebida.slice(0, 8),
      },
    )
  } catch (err) {
    return falhar(500, 'Erro validando chave.')
  }
  let nomeChave = ''
  for (const rec of registros) {
    if (rec.getString('chaveHash') === $security.sha256(recebida)) {
      nomeChave = rec.getString('nome')
      rec.set('ultimoUso', new Date().toISOString())
      $app.save(rec)
    }
  }
  if (!nomeChave) return falhar(401, 'Chave de API inválida ou revogada.')
  log.chaveNome = nomeChave

  // JSVM: e.request.body é um ReadCloser (não função); use requestInfo().body
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (errBody) {
    dados = {}
  }
  const texto = (nome) =>
    typeof dados[nome] === 'string' && dados[nome].trim() ? dados[nome].trim() : ''
  const clienteNome = texto('cliente')
  const clienteIdInformado = texto('clienteId')

  // Resolve o vínculo por ID: preferência para clienteId explícito; senão
  // resolve pelo nome no cadastro (compatibilidade com N8N e fluxos antigos).
  let clienteId = ''
  if (clienteIdInformado) {
    try {
      const c = $app.findRecordById('clientes', clienteIdInformado)
      clienteId = c.id
      if (!clienteNome) dados.cliente = c.getString('nome')
    } catch (err) {
      return falhar(400, 'clienteId informado não corresponde a nenhum cliente do cadastro.')
    }
  } else if (clienteNome) {
    try {
      const encontrados = $app.findRecordsByFilter('clientes', 'nome = {:n}', '', 1, 0, {
        n: clienteNome,
      })
      if (encontrados.length > 0) clienteId = encontrados[0].id
    } catch (err) {
      clienteId = ''
    }
  }
  if (!clienteId) return falhar(400, "Campo obrigatório ausente: 'cliente' ou 'clienteId'.")

  const agora = new Date()
  const slaHoras = Number(dados.slaHoras || 24) || 24
  const aberturaISO = agora.toISOString().slice(0, 19)
  const prazoISO = new Date(agora.getTime() + slaHoras * 3600000).toISOString().slice(0, 19)
  const rec = new Record($app.findCollectionByNameOrId('chamados'))
  rec.set('numero', 'API-' + agora.getTime().toString(36).toUpperCase())
  rec.set('cliente', clienteNome || dados.cliente)
  rec.set('clienteId', clienteId)
  rec.set('equipamento', texto('equipamento'))
  rec.set('tipo', texto('tipo') || 'Suporte N1')
  rec.set('prioridade', texto('prioridade') || 'Média')
  rec.set('status', texto('status') || 'Aberto')
  rec.set('aberturaISO', aberturaISO)
  rec.set('slaHoras', slaHoras)
  rec.set('prazoISO', prazoISO)
  rec.set('descricao', texto('descricao'))
  rec.set('tecnico', texto('tecnico'))
  rec.set('abertoViaPortal', false)
  rec.set(
    'timeline',
    JSON.stringify([
      {
        id: 'ev-api',
        dataHora: aberturaISO,
        autor: 'API externa (' + nomeChave + ')',
        descricao: 'Chamado criado via API de integração.',
        tipo: 'abertura',
      },
    ]),
  )
  try {
    $app.save(rec)
  } catch (err) {
    return falhar(400, 'Validação do PocketBase rejeitou o chamado: ' + err)
  }
  log.payload = JSON.stringify(dados).slice(0, 480)
  responder({ ok: true, chamado: resumir(rec) }, 201)
})

const atualizarHandler = (e) => {
  const log = { chaveNome: '', metodo: e.request.method, rota: e.request.url.path, payload: '' }
  const falhar = (status, msg) => responder({ ok: false, erro: msg }, status)
  const responder = (corpo, status) => {
    e.json(status, corpo)
    try {
      const r = new Record($app.findCollectionByNameOrId('log_api'))
      r.set('chaveNome', log.chaveNome || '—')
      r.set('metodo', log.metodo)
      r.set('rota', log.rota)
      r.set('status', status)
      r.set('payloadResumido', String(log.payload || '').slice(0, 480))
      r.set('resposta', String(corpo && corpo.erro ? corpo.erro : 'ok').slice(0, 280))
      $app.save(r)
    } catch (err) {
      console.log('log_api: falha ao registrar: ' + err)
    }
  }
  const resumir = (rec) => {
    let clienteNome = rec.getString('cliente')
    if (!clienteNome && rec.getString('clienteId')) {
      try {
        clienteNome = $app.findRecordById('clientes', rec.getString('clienteId')).getString('nome')
      } catch (err) {
        clienteNome = ''
      }
    }
    return {
      id: rec.id,
      numero: rec.getString('numero'),
      cliente: clienteNome,
      clienteId: rec.getString('clienteId'),
      tipo: rec.getString('tipo'),
      prioridade: rec.getString('prioridade'),
      status: rec.getString('status'),
      aberturaISO: rec.getString('aberturaISO'),
      prazoISO: rec.getString('prazoISO'),
      descricao: rec.getString('descricao'),
      tecnico: rec.getString('tecnico'),
    }
  }

  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return falhar(401, 'Informe o header X-API-Key.')
  let registros
  try {
    registros = $app.findRecordsByFilter(
      'chaves_api',
      'prefixo = {:p} && ativo = true',
      '',
      10,
      0,
      {
        p: recebida.slice(0, 8),
      },
    )
  } catch (err) {
    return falhar(500, 'Erro validando chave.')
  }
  let nomeChave = ''
  for (const rec of registros) {
    if (rec.getString('chaveHash') === $security.sha256(recebida)) {
      nomeChave = rec.getString('nome')
      rec.set('ultimoUso', new Date().toISOString())
      $app.save(rec)
    }
  }
  if (!nomeChave) return falhar(401, 'Chave de API inválida ou revogada.')
  log.chaveNome = nomeChave

  let rec
  try {
    rec = $app.findRecordById('chamados', e.request.pathValue('id'))
  } catch (err) {
    return falhar(404, 'Chamado não encontrado.')
  }
  // JSVM: e.request.body é um ReadCloser (não função); use requestInfo().body
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (errBody) {
    dados = {}
  }
  const permitidos = [
    'cliente',
    'equipamento',
    'tipo',
    'prioridade',
    'status',
    'descricao',
    'tecnico',
    'prazoISO',
  ]
  let alterou = false
  for (const campo of permitidos) {
    if (typeof dados[campo] === 'string' && dados[campo].trim()) {
      rec.set(campo, dados[campo].trim())
      alterou = true
    }
  }
  // cliente/clienteId: reamarra o vínculo por ID quando vier clienteId
  // explícito, ou resolve o nome informado contra o cadastro.
  if (typeof dados.clienteId === 'string' && dados.clienteId.trim()) {
    try {
      const c = $app.findRecordById('clientes', dados.clienteId.trim())
      rec.set('clienteId', c.id)
      rec.set('cliente', c.getString('nome'))
      alterou = true
    } catch (err) {
      return falhar(400, 'clienteId informado não corresponde a nenhum cliente do cadastro.')
    }
  } else if (typeof dados.cliente === 'string' && dados.cliente.trim()) {
    try {
      const encontrados = $app.findRecordsByFilter('clientes', 'nome = {:n}', '', 1, 0, {
        n: dados.cliente.trim(),
      })
      if (encontrados.length > 0) {
        rec.set('clienteId', encontrados[0].id)
        rec.set('cliente', dados.cliente.trim())
        alterou = true
      }
    } catch (err) {
      // nome sem cadastro: mantém só o texto, sem vínculo por ID
    }
  }
  if (dados.slaHoras !== undefined) {
    rec.set('slaHoras', Number(dados.slaHoras) || 24)
    alterou = true
  }
  if (!alterou) return falhar(400, 'Nenhum campo válido para atualizar.')
  try {
    $app.save(rec)
  } catch (err) {
    return falhar(400, 'Validação do PocketBase rejeitou a alteração: ' + err)
  }
  log.payload = JSON.stringify(dados).slice(0, 480)
  responder({ ok: true, chamado: resumir(rec) }, 200)
}
routerAdd('PUT', '/backend/v1/api/chamados/{id}', atualizarHandler)
routerAdd('PATCH', '/backend/v1/api/chamados/{id}', atualizarHandler)

routerAdd('DELETE', '/backend/v1/api/chamados/{id}', (e) => {
  const log = { chaveNome: '', metodo: e.request.method, rota: e.request.url.path, payload: '' }
  const falhar = (status, msg) => responder({ ok: false, erro: msg }, status)
  const responder = (corpo, status) => {
    e.json(status, corpo)
    try {
      const r = new Record($app.findCollectionByNameOrId('log_api'))
      r.set('chaveNome', log.chaveNome || '—')
      r.set('metodo', log.metodo)
      r.set('rota', log.rota)
      r.set('status', status)
      r.set('payloadResumido', String(log.payload || '').slice(0, 480))
      r.set('resposta', String(corpo && corpo.erro ? corpo.erro : 'ok').slice(0, 280))
      $app.save(r)
    } catch (err) {
      console.log('log_api: falha ao registrar: ' + err)
    }
  }

  const recebida = e.request.header.get('X-API-Key') || ''
  if (!recebida) return falhar(401, 'Informe o header X-API-Key.')
  let registros
  try {
    registros = $app.findRecordsByFilter(
      'chaves_api',
      'prefixo = {:p} && ativo = true',
      '',
      10,
      0,
      {
        p: recebida.slice(0, 8),
      },
    )
  } catch (err) {
    return falhar(500, 'Erro validando chave.')
  }
  let nomeChave = ''
  for (const rec of registros) {
    if (rec.getString('chaveHash') === $security.sha256(recebida)) {
      nomeChave = rec.getString('nome')
      rec.set('ultimoUso', new Date().toISOString())
      $app.save(rec)
    }
  }
  if (!nomeChave) return falhar(401, 'Chave de API inválida ou revogada.')
  log.chaveNome = nomeChave

  const id = e.request.pathValue('id')
  let rec
  try {
    rec = $app.findRecordById('chamados', id)
  } catch (err) {
    return falhar(404, 'Chamado não encontrado.')
  }
  try {
    $app.delete(rec)
  } catch (err) {
    return falhar(500, 'Falha ao excluir: ' + err)
  }
  log.payload = 'id=' + id
  responder({ ok: true, excluido: id }, 200)
})
