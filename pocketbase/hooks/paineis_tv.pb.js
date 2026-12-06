// Módulo Painéis de TV (Painel de Gestão à Vista) — rotas do token de exibição.
//
//   GET  /backend/v1/paineis-tv            → lista painéis (sessão admin)
//   POST /backend/v1/paineis-tv            → cria painel {nome, filial, blocos[], intervaloSegundos, ativo}
//   PUT  /backend/v1/paineis-tv/{id}       → edita painel (campos acima + ativo)
//   POST /backend/v1/paineis-tv/{id}/token → revoga/regenera o token (devolve o novo)
//   GET  /backend/v1/paineis-tv/exibir/{token} → valida o token (público); carimba ultimoAcesso
//
// A coleção paineis_tv tem TODAS as regras = admin: a exibição pública na TV
// nunca lê a coleção direto — passa pela rota de exibir, que valida o token e
// carimba o último acesso. Sem token válido: { ok: false } (a TV mostra a tela
// de pareamento, nunca um erro cru).
//
// NOTA (JSVM): helpers vêm duplicados inline em cada rota de propósito — o
// deploy do PocketBase exige lógica inline nos callbacks. Corpo de requisição
// lê-se com e.requestInfo().body (e.request.body é ReadCloser, não função).

const ehAdmin = (e) => {
  const a = e.auth
  return !!a && !!a.id && a.collection().name === 'users' && a.getString('perfil') === 'admin'
}

const BLOCOS_VALIDOS = ['atendimento', 'sla', 'locacoes', 'financeiro', 'filiais']

const lerBlocos = (valor) => {
  let arr = []
  if (Array.isArray(valor)) arr = valor
  else if (typeof valor === 'string' && valor.trim()) {
    try {
      const p = JSON.parse(valor)
      if (Array.isArray(p)) arr = p
    } catch (err) {
      arr = []
    }
  }
  return arr.filter((b) => BLOCOS_VALIDOS.indexOf(b) !== -1)
}

const serializarPainel = (rec) => ({
  id: rec.id,
  nome: rec.getString('nome'),
  filial: rec.getString('filial'),
  blocos: (() => {
    const raw = rec.getString('blocos') || '[]'
    try {
      const p = JSON.parse(raw)
      return Array.isArray(p) ? p : []
    } catch (err) {
      return []
    }
  })(),
  intervaloSegundos: rec.getInt('intervaloSegundos') || 15,
  ativo: rec.getBool('ativo'),
  token: rec.getString('token'),
  ultimoAcesso: rec.getString('ultimoAcesso') || null,
  created: rec.getString('created'),
})

/* --------------------------- GET /paineis-tv (lista) --------------------------- */
routerAdd('GET', '/backend/v1/paineis-tv', (e) => {
  if (!ehAdmin(e)) {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let recs = []
  try {
    recs = $app.findRecordsByFilter('paineis_tv', '', 'nome', 200, 0)
  } catch (err) {
    e.json(500, { ok: false, erro: 'Falha ao listar painéis: ' + err })
    return
  }
  const paineis = []
  for (const rec of recs) paineis.push(serializarPainel(rec))
  e.json(200, { ok: true, paineis: paineis })
})

/* --------------------------- POST /paineis-tv (criar) -------------------------- */
routerAdd('POST', '/backend/v1/paineis-tv', (e) => {
  if (!ehAdmin(e)) {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (errBody) {
    dados = {}
  }
  const nome = typeof dados.nome === 'string' ? dados.nome.trim().slice(0, 80) : ''
  if (!nome) {
    e.json(400, { ok: false, erro: "Informe o campo 'nome' do painel." })
    return
  }
  const filial = typeof dados.filial === 'string' ? dados.filial.trim().slice(0, 120) : ''
  const blocos = lerBlocos(dados.blocos)
  const intervalo =
    [10, 15, 30, 60].indexOf(dados.intervaloSegundos) !== -1 ? dados.intervaloSegundos : 15

  const rec = new Record($app.findCollectionByNameOrId('paineis_tv'))
  rec.set('nome', nome)
  rec.set('filial', filial)
  rec.set('blocos', JSON.stringify(blocos))
  rec.set('intervaloSegundos', intervalo)
  rec.set('ativo', dados.ativo !== false)
  rec.set('token', $security.randomString(32))
  rec.set('ultimoAcesso', '')
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao salvar o painel: ' + err })
    return
  }
  e.json(201, { ok: true, painel: serializarPainel(rec) })
})

/* ----------------------- PUT /paineis-tv/{id} (editar) ------------------------- */
routerAdd('PUT', '/backend/v1/paineis-tv/{id}', (e) => {
  if (!ehAdmin(e)) {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let rec
  try {
    rec = $app.findRecordById('paineis_tv', e.request.pathValue('id'))
  } catch (err) {
    e.json(404, { ok: false, erro: 'Painel não encontrado.' })
    return
  }
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (errBody) {
    dados = {}
  }
  if (typeof dados.nome === 'string' && dados.nome.trim())
    rec.set('nome', dados.nome.trim().slice(0, 80))
  if (typeof dados.filial === 'string') rec.set('filial', dados.filial.trim().slice(0, 120))
  if (dados.blocos !== undefined) rec.set('blocos', JSON.stringify(lerBlocos(dados.blocos)))
  if ([10, 15, 30, 60].indexOf(dados.intervaloSegundos) !== -1)
    rec.set('intervaloSegundos', dados.intervaloSegundos)
  if (typeof dados.ativo === 'boolean') rec.set('ativo', dados.ativo)
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao atualizar o painel: ' + err })
    return
  }
  e.json(200, { ok: true, painel: serializarPainel(rec) })
})

/* -------------------- POST /paineis-tv/{id}/token (regenerar) ------------------ */
routerAdd('POST', '/backend/v1/paineis-tv/{id}/token', (e) => {
  if (!ehAdmin(e)) {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  let rec
  try {
    rec = $app.findRecordById('paineis_tv', e.request.pathValue('id'))
  } catch (err) {
    e.json(404, { ok: false, erro: 'Painel não encontrado.' })
    return
  }
  rec.set('token', $security.randomString(32))
  rec.set('ultimoAcesso', '')
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao regenerar o token: ' + err })
    return
  }
  e.json(200, { ok: true, painel: serializarPainel(rec) })
})

/* --------------------- GET /paineis-tv/exibir/{token} (público) ---------------- */
// Valida o token da TV. Público por design: o monitor da sala não tem login.
// Devolve APENAS metadados de exibição (nome, filial, blocos, intervalo) —
// nunca a lista completa de painéis nem dados de outras coleções.
routerAdd('GET', '/backend/v1/paineis-tv/exibir/{token}', (e) => {
  const token = e.request.pathValue('token') || ''
  if (!token) {
    e.json(400, { ok: false, erro: 'Token ausente.' })
    return
  }
  let recs = []
  try {
    recs = $app.findRecordsByFilter('paineis_tv', 'token = {:token}', '', 1, 0, { token: token })
  } catch (err) {
    e.json(500, { ok: false, erro: 'Falha ao validar o token.' })
    return
  }
  if (recs.length === 0 || !recs[0].getBool('ativo')) {
    e.json(404, { ok: false, erro: 'Token inválido ou painel inativo.' })
    return
  }
  const rec = recs[0]
  // Carimba o último acesso (best-effort; falha de gravação não quebra a exibição)
  try {
    const p = new Date().toISOString()
    rec.set('ultimoAcesso', p)
    $app.save(rec)
  } catch (errSave) {
    console.log('paineis_tv: falha ao carimbar ultimoAcesso: ' + errSave)
  }
  e.json(200, { ok: true, painel: serializarPainel(rec) })
})
