// Módulo de Integração API — rotas de GERENCIAMENTO usadas pela tela
// /integracoes (painel), distintas do endpoint público /backend/v1/api/chamados:
//
//   GET  /backend/v1/api/chaves          → lista chaves (nome, prefixo, ativo, ultimoUso)
//   POST /backend/v1/api/chaves          → cria chave {nome}; valor completo retornado
//                                          UMA única vez (guardamos sha256 + prefixo 8)
//   PUT  /backend/v1/api/chaves/{id}     → revoga/reativa {ativo: bool}
//   GET  /backend/v1/api/log             → últimos 50 registros de log_api
//
// Autenticação destas rotas: sessão de usuário autenticado com perfil "admin"
// (Admin/Gestor) via token do SDK — NÃO X-API-Key. As coleções chaves_api e
// log_api têm regras null (só superuser/backend), então TODO acesso passa aqui.
//
// NOTA (JSVM): helpers vêm duplicados inline em cada rota de propósito — o
// deploy do PocketBase exige lógica inline nos callbacks.

/* ---------------------------- GET /chaves (lista) ---------------------------- */
routerAdd('GET', '/backend/v1/api/chaves', (e) => {
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let recs = []
  try {
    recs = $app.findRecordsByFilter('chaves_api', '', '-created', 100, 0)
  } catch (err) {
    e.json(500, { ok: false, erro: 'Falha ao listar chaves: ' + err })
    return
  }
  const chaves = []
  for (const rec of recs) {
    chaves.push({
      id: rec.id,
      nome: rec.getString('nome'),
      prefixo: rec.getString('prefixo'),
      ativo: rec.getBool('ativo'),
      ultimoUso: rec.getString('ultimoUso') || null,
      created: rec.getString('created'),
    })
  }
  e.json(200, { ok: true, chaves: chaves, perfil: a.getString('perfil') })
})

/* ---------------------------- POST /chaves (criar) --------------------------- */
routerAdd('POST', '/backend/v1/api/chaves', (e) => {
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  const dados = e.request.body() || {}
  const nome = typeof dados.nome === 'string' ? dados.nome.trim().slice(0, 120) : ''
  if (!nome) {
    e.json(400, { ok: false, erro: "Informe o campo 'nome' da chave." })
    return
  }
  // Valor completo: prefixo "iarx_" + 40 chars aleatórios. Guardamos só o
  // sha256 + os 8 primeiros chars (prefixo); o valor NUNCA é persistido.
  const valor = 'iarx_' + $security.randomString(40)
  const rec = new Record($app.findCollectionByNameOrId('chaves_api'))
  rec.set('nome', nome)
  rec.set('prefixo', valor.slice(0, 8))
  rec.set('chaveHash', $security.sha256(valor))
  rec.set('ativo', true)
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao salvar a chave: ' + err })
    return
  }
  try {
    const r = new Record($app.findCollectionByNameOrId('log_api'))
    r.set('chaveNome', nome)
    r.set('metodo', 'POST')
    r.set('rota', '/backend/v1/api/chaves (gestão por ' + a.getString('email') + ')')
    r.set('status', 201)
    r.set('payloadResumido', 'nome=' + nome)
    r.set('resposta', 'chave criada')
    $app.save(r)
  } catch (err) {
    console.log('log_api (gestão): falha ao registrar: ' + err)
  }
  e.json(201, {
    ok: true,
    chave: {
      id: rec.id,
      nome: rec.getString('nome'),
      prefixo: rec.getString('prefixo'),
      ativo: rec.getBool('ativo'),
      ultimoUso: null,
      created: rec.getString('created'),
    },
    // exibida UMA vez, nunca mais recuperável
    valor: valor,
  })
})

/* --------------------- PUT /chaves/{id} (revogar/reativar) -------------------- */
routerAdd('PUT', '/backend/v1/api/chaves/{id}', (e) => {
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let rec
  try {
    rec = $app.findRecordById('chaves_api', e.request.pathValue('id'))
  } catch (err) {
    e.json(404, { ok: false, erro: 'Chave não encontrada.' })
    return
  }
  const dados = e.request.body() || {}
  if (typeof dados.ativo !== 'boolean') {
    e.json(400, { ok: false, erro: 'Envie { ativo: true|false }.' })
    return
  }
  rec.set('ativo', dados.ativo)
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao atualizar a chave: ' + err })
    return
  }
  try {
    const r = new Record($app.findCollectionByNameOrId('log_api'))
    r.set('chaveNome', rec.getString('nome'))
    r.set('metodo', 'PUT')
    r.set('rota', '/backend/v1/api/chaves (gestão por ' + a.getString('email') + ')')
    r.set('status', 200)
    r.set('payloadResumido', 'ativo=' + dados.ativo)
    r.set('resposta', dados.ativo ? 'chave reativada' : 'chave revogada')
    $app.save(r)
  } catch (err) {
    console.log('log_api (gestão): falha ao registrar: ' + err)
  }
  e.json(200, {
    ok: true,
    chave: {
      id: rec.id,
      nome: rec.getString('nome'),
      prefixo: rec.getString('prefixo'),
      ativo: rec.getBool('ativo'),
      ultimoUso: rec.getString('ultimoUso') || null,
      created: rec.getString('created'),
    },
  })
})

/* ------------------------------- GET /api/log -------------------------------- */
routerAdd('GET', '/backend/v1/api/log', (e) => {
  const a = e.auth
  if (!a || !a.id || a.collection().name !== 'users' || a.getString('perfil') !== 'admin') {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let recs = []
  try {
    recs = $app.findRecordsByFilter('log_api', '', '-created', 50, 0)
  } catch (err) {
    e.json(500, { ok: false, erro: 'Falha ao ler o log: ' + err })
    return
  }
  const logs = []
  for (const rec of recs) {
    logs.push({
      id: rec.id,
      chaveNome: rec.getString('chaveNome'),
      metodo: rec.getString('metodo'),
      rota: rec.getString('rota'),
      status: rec.getInt('status'),
      payloadResumido: rec.getString('payloadResumido'),
      resposta: rec.getString('resposta'),
      created: rec.getString('created'),
    })
  }
  e.json(200, { ok: true, logs: logs })
})

/* ----------------------------------------------------------------------------
 * TESTE PONTUAL (temporário): a cada minuto o próprio backend chama
 * POST + DELETE /backend/v1/api/chamados com a chave demo "N8N Automações",
 * provando o endpoint de ponta a ponta. Cada rodada se limpa (exclui o chamado
 * de teste) e registra em log_api. Será removido do arquivo após a verificação.
 * -------------------------------------------------------------------------- */
cronAdd('teste_api_pontual', '*/2 * * * *', () => {
  const base = $os.getenv('PB_INSTANCE_URL') || ''
  if (!base) {
    console.log('teste_api_pontual: PB_INSTANCE_URL ausente')
    return
  }
  const url = base.indexOf('://') >= 0 ? base : 'https://' + base
  // Valor da chave demo semeada pela migração 1750000012.
  const chave = 'sd-iarx-n8n-demo-chave-2026'
  let criado = null
  try {
    const res = $http.send({
      url: url + '/backend/v1/api/chamados',
      method: 'POST',
      headers: { 'X-API-Key': chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'criar',
        cliente: 'Matriz SP (teste automático)',
        tipo: 'Suporte N1',
        prioridade: 'Baixa',
        descricao: 'Chamado de teste do endpoint de integração — será excluído automaticamente.',
      }),
      timeout: 15,
    })
    console.log(
      'teste_api_pontual POST → ' + res.status_code + ' ' + String(res.body || '').slice(0, 300),
    )
    const corpo = JSON.parse(res.body || '{}')
    if (res.status_code === 201 && corpo.chamado && corpo.chamado.id) criado = corpo.chamado.id
  } catch (err) {
    console.log('teste_api_pontual POST falhou: ' + err)
  }
  if (!criado) return
  try {
    const del = $http.send({
      url: url + '/backend/v1/api/chamados/' + criado,
      method: 'DELETE',
      headers: { 'X-API-Key': chave },
      timeout: 15,
    })
    console.log(
      'teste_api_pontual DELETE ' +
        criado +
        ' → ' +
        del.status_code +
        ' ' +
        String(del.body || '').slice(0, 200),
    )
  } catch (err) {
    console.log('teste_api_pontual DELETE falhou: ' + err)
  }
})
