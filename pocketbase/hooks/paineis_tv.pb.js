// Módulo Painéis de TV (Painel de Gestão à Vista) — rotas do token de exibição.
//
//   GET  /backend/v1/paineis-tv                 → lista painéis (sessão admin)
//   POST /backend/v1/paineis-tv                 → cria painel {nome, filial, blocos[], intervaloSegundos, ativo}
//   PUT  /backend/v1/paineis-tv/{id}            → edita painel (campos acima + ativo + avisos + rodape)
//   DELETE /backend/v1/paineis-tv/{id}          → exclui painel (admin)
//   POST /backend/v1/paineis-tv/{id}/token      → revoga/regenera o token (devolve o novo)
//   GET  /backend/v1/paineis-tv/exibir/{token}  → valida o token (público); carimba ultimoAcesso
//                                                 e devolve config + DADOS reais dos blocos
//
// A coleção paineis_tv tem TODAS as regras = admin: a exibição pública na TV
// nunca lê a coleção direto — passa pela rota de exibir, que valida o token e
// carimba o último acesso. Sem token válido: 404 (a TV mostra a tela de
// pareamento, nunca um erro cru). O token especial "padrao" devolve o primeiro
// painel ativo (tela /tv sem ?t= usa esse padrão).
//
// Chamados/locacoes/filiais/titulos também exigem login pelas regras da
// coleção, e o monitor da sala não tem sessão: os DADOS dos blocos vêm
// calculados nesta resposta (mesma fonte do banco, leitura só de campos
// necessários, sem texto completo de descrições sensíveis além do resumo).
//
// ⚠ JSVM/PocketBase: a lógica vai DUPLICADA inline dentro de cada callback de
// rota — declarações de nível topo não são visíveis dentro dos callbacks
// (executados em pool separado) e causam ReferenceError. Corpo de requisição
// lê-se com e.requestInfo().body (e.request.body é ReadCloser, não função).
// As rotas de GESTÃO consultam também as coleções de dados para a prévia
// (contadores por status, SLA em risco, locações vencendo, titulos e filiais).
//
// Carrossel (formato BI Bitrix24): além de "blocos" + "intervaloSegundos"
// (fallback/compatibilidade), o painel pode ter "slides" — lista de
// { bloco, filiaisSelecionadas[], tempoSegundos, ordem, ativo }. Cada slide
// tem tempo próprio; slide sem tempo usa o intervalo global. Painel sem
// "slides" deriva o carrossel de "blocos" (um slide por bloco).
//
// Personalização visual por painel (aditiva): corPrimaria, corFundo (hex
// #RRGGBB) e logo (arquivo JPG/PNG/SVG, máx 2 MB). Painel sem cor gravada usa
// os defaults (#4A7EB5 primária IARX, #0B1220 fundo) resolvidos no front.
// Edição de logo: multipart/form-data (mesmo mecanismo dos anexos de locações)
// — ⚠ em multipart o e.requestInfo().body NÃO traz os campos de texto do
// FormData: os textos lêm-se de e.request.multipartForm (form.values), o
// arquivo com e.findUploadedFiles("logo") e "removerLogo": true limpa o campo
// (set null). Em JSON puro (sem logo), segue e.requestInfo().body.

routerAdd('GET', '/backend/v1/paineis-tv', (e) => {
  // Helpers INLINE (obrigatório no JSVM: declarações de nível topo não são
  // visíveis dentro dos callbacks).
  function listaSegura(rec, campo) {
    try {
      const bruto = rec.getString(campo) || '[]'
      const lista = JSON.parse(bruto)
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  function lerSlides(rec) {
    try {
      const bruto = rec.getString('slides') || '[]'
      const lista = JSON.parse(bruto)
      if (!Array.isArray(lista)) return []
      const saida = []
      for (const s of lista) {
        if (!s || typeof s !== 'object') continue
        saida.push({
          bloco: typeof s.bloco === 'string' ? s.bloco : '',
          filiaisSelecionadas: Array.isArray(s.filiaisSelecionadas) ? s.filiaisSelecionadas : [],
          tempoSegundos: typeof s.tempoSegundos === 'number' ? s.tempoSegundos : 0,
          ordem: typeof s.ordem === 'number' ? s.ordem : 0,
          ativo: s.ativo !== false,
        })
      }
      return saida
    } catch (err) {
      return []
    }
  }
  // URL pública do arquivo PocketBase: /api/files/{collectionId}/{recId}/{nome}
  function urlDeArquivo(r, nome) {
    try {
      return '/api/files/' + r.collection().id + '/' + r.id + '/' + encodeURIComponent(nome)
    } catch (err) {
      return null
    }
  }
  const a = e.auth
  const ehAdmin =
    !!a && !!a.id && a.collection().name === 'users' && a.getString('perfil') === 'admin'
  if (!ehAdmin) {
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
  for (const rec of recs) {
    paineis.push({
      id: rec.id,
      nome: rec.getString('nome'),
      filial: rec.getString('filial'),
      blocos: listaSegura(rec, 'blocos'),
      slides: lerSlides(rec),
      intervaloSegundos: rec.getInt('intervaloSegundos') || 15,
      ativo: rec.getBool('ativo'),
      token: rec.getString('token'),
      ultimoAcesso: rec.getString('ultimoAcesso') || null,
      corPrimaria: rec.getString('corPrimaria') || null,
      corFundo: rec.getString('corFundo') || null,
      logo: rec.getString('logo') || null,
      logoUrl: rec.getString('logo') ? urlDeArquivo(rec, rec.getString('logo')) : null,
      created: rec.getString('created'),
    })
  }
  e.json(200, { ok: true, paineis: paineis })
})

routerAdd('POST', '/backend/v1/paineis-tv', (e) => {
  const a = e.auth
  const ehAdmin =
    !!a && !!a.id && a.collection().name === 'users' && a.getString('perfil') === 'admin'
  if (!ehAdmin) {
    e.json(403, { ok: false, erro: 'Acesso restrito a Admin/Gestor autenticado.' })
    return
  }
  // Corpo: multipart (logo anexada) expõe os textos em e.request.multipartForm
  // (e.requestInfo().body NÃO traz campos de texto do FormData); JSON puro usa
  // requestInfo().body. Os helpers vêm DUPLICADOS inline (regra do JSVM).
  function camposDaRequisicao(ev) {
    try {
      const mf = ev.request.multipartForm
      if (mf && mf.values && mf.values.length > 0) {
        const saida = {}
        for (const kv of mf.values) {
          if (kv && typeof kv.key === 'string') saida[kv.key] = kv.value
        }
        return saida
      }
    } catch (errForm) {
      console.log('paineis_tv: falha ao ler multipartForm: ' + errForm)
    }
    try {
      return ev.requestInfo().body || {}
    } catch (errBody) {
      return {}
    }
  }
  function textoDe(dados, campo, maxLen) {
    const v = dados[campo]
    if (typeof v !== 'string') return undefined
    return maxLen ? v.trim().slice(0, maxLen) : v.trim()
  }
  function listaDe(dados, campo) {
    const v = dados[campo]
    if (typeof v !== 'string' || !v.trim()) return undefined
    try {
      const p = JSON.parse(v)
      return Array.isArray(p) ? p : undefined
    } catch (err) {
      return undefined
    }
  }
  const dados = camposDaRequisicao(e)
  const BLOCOS_VALIDOS = [
    'atendimento',
    'sla',
    'metricas_sla',
    'locacoes',
    'avisos',
    'financeiro',
    'filiais',
  ]
  // Helpers INLINE (regra de scoping do JSVM — nível de topo não é visível aqui).
  function corHexValida(v) {
    return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim())
      ? v.trim().toUpperCase()
      : null
  }
  function arquivoDeForm(ev, campo) {
    try {
      const arqs = ev.findUploadedFiles(campo)
      if (arqs && arqs.length > 0) return arqs[0]
    } catch (err) {
      console.log('paineis_tv: falha ao ler o arquivo ' + campo + ': ' + err)
    }
    return null
  }
  function slidesValidos(entrada, intervaloDefault) {
    const saida = []
    if (!Array.isArray(entrada)) return saida
    for (const s of entrada) {
      if (!s || typeof s !== 'object') continue
      if (BLOCOS_VALIDOS.indexOf(s.bloco) === -1) continue
      saida.push({
        bloco: s.bloco,
        filiaisSelecionadas: Array.isArray(s.filiaisSelecionadas) ? s.filiaisSelecionadas : [],
        tempoSegundos:
          typeof s.tempoSegundos === 'number' && s.tempoSegundos >= 5 && s.tempoSegundos <= 600
            ? Math.round(s.tempoSegundos)
            : intervaloDefault,
        ordem: typeof s.ordem === 'number' ? s.ordem : saida.length,
        ativo: s.ativo !== false,
      })
    }
    return saida
  }
  const blocosEntrada = listaDe(dados, 'blocos') || []
  const blocos = blocosEntrada.filter((b) => BLOCOS_VALIDOS.indexOf(b) !== -1)
  const nome = textoDe(dados, 'nome', 80) || ''
  if (!nome) {
    e.json(400, { ok: false, erro: "Informe o campo 'nome' do painel." })
    return
  }
  const filial = textoDe(dados, 'filial', 120) || ''
  const avisos = textoDe(dados, 'avisos', 2000) || ''
  const rodape = textoDe(dados, 'rodape', 300) || ''
  const intervaloBruto = Number(dados.intervaloSegundos)
  const intervalo = [10, 15, 30, 60].indexOf(intervaloBruto) !== -1 ? intervaloBruto : 15
  const slides = slidesValidos(listaDe(dados, 'slides') || [], intervalo)
  const corPrimaria = corHexValida(dados.corPrimaria)
  const corFundo = corHexValida(dados.corFundo)
  // Em multipart o valor chega como string ("true"/"false"); em JSON, boolean.
  const ativoBruto = dados.ativo
  const ativo = ativoBruto === false || ativoBruto === 'false' || ativoBruto === '0' ? false : true
  const rec = new Record($app.findCollectionByNameOrId('paineis_tv'))
  rec.set('nome', nome)
  rec.set('filial', filial)
  rec.set('blocos', JSON.stringify(blocos))
  rec.set('slides', JSON.stringify(slides))
  rec.set('intervaloSegundos', intervalo)
  rec.set('ativo', ativo)
  rec.set('avisos', avisos)
  rec.set('rodape', rodape)
  rec.set('token', $security.randomString(32))
  rec.set('ultimoAcesso', '')
  if (corPrimaria) rec.set('corPrimaria', corPrimaria)
  if (corFundo) rec.set('corFundo', corFundo)
  const arquivoLogo = arquivoDeForm(e, 'logo')
  if (arquivoLogo) {
    try {
      rec.set('logo', arquivoLogo)
    } catch (errLogo) {
      e.json(400, { ok: false, erro: 'Falha ao anexar a logo: ' + errLogo })
      return
    }
  }
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao salvar o painel: ' + err })
    return
  }
  e.json(201, {
    ok: true,
    painel: {
      id: rec.id,
      nome: rec.getString('nome'),
      filial: rec.getString('filial'),
      blocos: blocos,
      slides: slides,
      intervaloSegundos: rec.getInt('intervaloSegundos') || 15,
      ativo: rec.getBool('ativo'),
      token: rec.getString('token'),
      ultimoAcesso: rec.getString('ultimoAcesso') || null,
      avisos: rec.getString('avisos'),
      rodape: rec.getString('rodape'),
      corPrimaria: rec.getString('corPrimaria') || null,
      corFundo: rec.getString('corFundo') || null,
      logo: rec.getString('logo') || null,
      logoUrl: rec.getString('logo') ? urlDeArquivo(rec, rec.getString('logo')) : null,
      created: rec.getString('created'),
    },
  })
})

routerAdd('PUT', '/backend/v1/paineis-tv/{id}', (e) => {
  const a = e.auth
  const ehAdmin =
    !!a && !!a.id && a.collection().name === 'users' && a.getString('perfil') === 'admin'
  if (!ehAdmin) {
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
  // Corpo: multipart (logo anexada) expõe os textos em e.request.multipartForm
  // (e.requestInfo().body NÃO traz campos de texto do FormData); JSON puro usa
  // requestInfo().body. Helpers DUPLICADOS inline (regra de scoping do JSVM).
  function camposDaRequisicao(ev) {
    try {
      const mf = ev.request.multipartForm
      if (mf && mf.values && mf.values.length > 0) {
        const saida = {}
        for (const kv of mf.values) {
          if (kv && typeof kv.key === 'string') saida[kv.key] = kv.value
        }
        return saida
      }
    } catch (errForm) {
      console.log('paineis_tv: falha ao ler multipartForm: ' + errForm)
    }
    try {
      return ev.requestInfo().body || {}
    } catch (errBody) {
      return {}
    }
  }
  const dados = camposDaRequisicao(e)
  const BLOCOS_VALIDOS = [
    'atendimento',
    'sla',
    'metricas_sla',
    'locacoes',
    'avisos',
    'financeiro',
    'filiais',
  ]
  // Helpers INLINE (regra de scoping do JSVM — nível de topo não é visível aqui).
  function textoDe(d, campo, maxLen) {
    const v = d[campo]
    if (typeof v !== 'string') return undefined
    return maxLen ? v.trim().slice(0, maxLen) : v.trim()
  }
  function listaDe(d, campo) {
    const v = d[campo]
    if (typeof v !== 'string' || !v.trim()) return undefined
    try {
      const p = JSON.parse(v)
      return Array.isArray(p) ? p : undefined
    } catch (err) {
      return undefined
    }
  }
  function listaSegura(r, campo) {
    try {
      const lista = JSON.parse(r.getString(campo) || '[]')
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  function lerSlides(r) {
    try {
      const lista = JSON.parse(r.getString('slides') || '[]')
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  function slidesValidos(entrada, intervaloDefault) {
    const saida = []
    if (!Array.isArray(entrada)) return saida
    for (const s of entrada) {
      if (!s || typeof s !== 'object') continue
      if (BLOCOS_VALIDOS.indexOf(s.bloco) === -1) continue
      saida.push({
        bloco: s.bloco,
        filiaisSelecionadas: Array.isArray(s.filiaisSelecionadas) ? s.filiaisSelecionadas : [],
        tempoSegundos:
          typeof s.tempoSegundos === 'number' && s.tempoSegundos >= 5 && s.tempoSegundos <= 600
            ? Math.round(s.tempoSegundos)
            : intervaloDefault,
        ordem: typeof s.ordem === 'number' ? s.ordem : saida.length,
        ativo: s.ativo !== false,
      })
    }
    return saida
  }
  function corHexValida(v) {
    return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim())
      ? v.trim().toUpperCase()
      : null
  }
  function arquivoDeForm(ev, campo) {
    try {
      const arqs = ev.findUploadedFiles(campo)
      if (arqs && arqs.length > 0) return arqs[0]
    } catch (err) {
      console.log('paineis_tv: falha ao ler o arquivo ' + campo + ': ' + err)
    }
    return null
  }
  const nome = textoDe(dados, 'nome', 80)
  if (nome) rec.set('nome', nome)
  const filial = textoDe(dados, 'filial', 120)
  if (filial !== undefined) rec.set('filial', filial)
  const blocosEntrada = listaDe(dados, 'blocos')
  if (blocosEntrada !== undefined)
    rec.set('blocos', JSON.stringify(blocosEntrada.filter((b) => BLOCOS_VALIDOS.indexOf(b) !== -1)))
  const intervaloBruto = Number(dados.intervaloSegundos)
  if ([10, 15, 30, 60].indexOf(intervaloBruto) !== -1) rec.set('intervaloSegundos', intervaloBruto)
  // Em multipart o valor chega como string ("true"/"false"); em JSON, boolean.
  const ativoBruto = dados.ativo
  if (ativoBruto === true || ativoBruto === 'true') rec.set('ativo', true)
  if (ativoBruto === false || ativoBruto === 'false') rec.set('ativo', false)
  const avisos = textoDe(dados, 'avisos', 2000)
  if (avisos !== undefined) rec.set('avisos', avisos)
  const rodape = textoDe(dados, 'rodape', 300)
  if (rodape !== undefined) rec.set('rodape', rodape)
  const slidesEntrada = listaDe(dados, 'slides')
  if (slidesEntrada !== undefined)
    rec.set(
      'slides',
      JSON.stringify(slidesValidos(slidesEntrada, rec.getInt('intervaloSegundos') || 15)),
    )
  const corPrimaria = corHexValida(dados.corPrimaria)
  if (corPrimaria) rec.set('corPrimaria', corPrimaria)
  const corFundo = corHexValida(dados.corFundo)
  if (corFundo) rec.set('corFundo', corFundo)
  const removerLogo =
    dados.removerLogo === true || dados.removerLogo === 'true' || dados.removerLogo === '1'
  if (removerLogo) rec.set('logo', null)
  const arquivoLogo = arquivoDeForm(e, 'logo')
  if (arquivoLogo) rec.set('logo', arquivoLogo)
  try {
    $app.save(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao atualizar o painel: ' + err })
    return
  }
  e.json(200, {
    ok: true,
    painel: {
      id: rec.id,
      nome: rec.getString('nome'),
      filial: rec.getString('filial'),
      blocos: listaSegura(rec, 'blocos'),
      slides: lerSlides(rec),
      intervaloSegundos: rec.getInt('intervaloSegundos') || 15,
      ativo: rec.getBool('ativo'),
      token: rec.getString('token'),
      ultimoAcesso: rec.getString('ultimoAcesso') || null,
      avisos: rec.getString('avisos'),
      rodape: rec.getString('rodape'),
      corPrimaria: rec.getString('corPrimaria') || null,
      corFundo: rec.getString('corFundo') || null,
      logo: rec.getString('logo') || null,
      logoUrl: rec.getString('logo') ? urlDeArquivo(rec, rec.getString('logo')) : null,
      created: rec.getString('created'),
    },
  })
})

routerAdd('DELETE', '/backend/v1/paineis-tv/{id}', (e) => {
  const a = e.auth
  const ehAdmin =
    !!a && !!a.id && a.collection().name === 'users' && a.getString('perfil') === 'admin'
  if (!ehAdmin) {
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
  try {
    $app.delete(rec)
  } catch (err) {
    e.json(400, { ok: false, erro: 'Falha ao excluir o painel: ' + err })
    return
  }
  e.json(200, { ok: true })
})

routerAdd('POST', '/backend/v1/paineis-tv/{id}/token', (e) => {
  // Helpers INLINE (regra de scoping do JSVM — nível de topo não é visível aqui).
  function urlDeArquivo(r, nome) {
    try {
      return '/api/files/' + r.collection().id + '/' + r.id + '/' + encodeURIComponent(nome)
    } catch (err) {
      return null
    }
  }
  function listaSegura(r, campo) {
    try {
      const lista = JSON.parse(r.getString(campo) || '[]')
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  function lerSlides(r) {
    try {
      const lista = JSON.parse(r.getString('slides') || '[]')
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  const a = e.auth
  const ehAdmin =
    !!a && !!a.id && a.collection().name === 'users' && a.getString('perfil') === 'admin'
  if (!ehAdmin) {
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
  e.json(200, {
    ok: true,
    painel: {
      id: rec.id,
      nome: rec.getString('nome'),
      filial: rec.getString('filial'),
      blocos: listaSegura(rec, 'blocos'),
      slides: lerSlides(rec),
      intervaloSegundos: rec.getInt('intervaloSegundos') || 15,
      ativo: rec.getBool('ativo'),
      token: rec.getString('token'),
      ultimoAcesso: rec.getString('ultimoAcesso') || null,
      avisos: rec.getString('avisos'),
      rodape: rec.getString('rodape'),
      corPrimaria: rec.getString('corPrimaria') || null,
      corFundo: rec.getString('corFundo') || null,
      logo: rec.getString('logo') || null,
      logoUrl: rec.getString('logo') ? urlDeArquivo(rec, rec.getString('logo')) : null,
      created: rec.getString('created'),
    },
  })
})

// Rota de EXIBIÇÃO: pública por design (o monitor da sala não tem login).
// Devolve os metadados de exibição (nome, filial, blocos, intervalo, avisos,
// rodapé) + os DADOS reais calculados dos blocos — nunca a lista de painéis.
routerAdd('GET', '/backend/v1/paineis-tv/exibir/{token}', (e) => {
  // Helpers INLINE (regra de scoping do JSVM — nível de topo não é visível aqui).
  const BLOCOS_VALIDOS = [
    'atendimento',
    'sla',
    'metricas_sla',
    'locacoes',
    'avisos',
    'financeiro',
    'filiais',
  ]
  function listaSegura(r, campo) {
    try {
      const lista = JSON.parse(r.getString(campo) || '[]')
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  function lerSlides(r) {
    try {
      const lista = JSON.parse(r.getString('slides') || '[]')
      return Array.isArray(lista) ? lista : []
    } catch (err) {
      return []
    }
  }
  // URL pública do arquivo PocketBase: /api/files/{collectionId}/{recId}/{nome}
  function urlDeArquivo(r, nome) {
    try {
      return '/api/files/' + r.collection().id + '/' + r.id + '/' + encodeURIComponent(nome)
    } catch (err) {
      console.log('paineis_tv: falha ao montar a URL da logo: ' + err)
      return null
    }
  }
  const token = e.request.pathValue('token') || ''
  if (!token) {
    e.json(400, { ok: false, erro: 'Token ausente.' })
    return
  }
  // Token especial "padrao" → primeiro painel ativo (tela /tv sem ?t=).
  let recs = []
  try {
    if (token === 'padrao') {
      // Sem sort: paineis_tv não tem campo "created" (coleção criada sem
      // autodate) e ordenar por ele dava 500 no /tv sem ?t=.
      recs = $app.findRecordsByFilter('paineis_tv', 'ativo = true', '', 1, 0)
    } else {
      recs = $app.findRecordsByFilter('paineis_tv', 'token = {:token}', '', 1, 0, {
        token: token,
      })
    }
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
    rec.set('ultimoAcesso', new Date().toISOString().slice(0, 19))
    $app.save(rec)
  } catch (errSave) {
    console.log('paineis_tv: falha ao carimbar ultimoAcesso: ' + errSave)
  }
  const blocos = listaSegura(rec, 'blocos')
  const slides = lerSlides(rec)

  // Carrossel efetivo da exibição: com "slides" usa a lista configurada
  // (ordem + tempo por slide + filiais selecionadas); sem "slides" deriva um
  // slide por bloco ativo com o intervalo global (painéis antigos, compatível).
  const intervaloGlobal = rec.getInt('intervaloSegundos') || 15
  let carrossel = []
  if (slides.length > 0) {
    for (const s of slides) {
      if (!s || !s.ativo) continue
      if (BLOCOS_VALIDOS.indexOf(s.bloco) === -1) continue
      carrossel.push({
        bloco: s.bloco,
        tempoSegundos: s.tempoSegundos || intervaloGlobal,
        filiaisSelecionadas: Array.isArray(s.filiaisSelecionadas) ? s.filiaisSelecionadas : [],
      })
    }
  } else {
    for (const b of blocos) {
      if (BLOCOS_VALIDOS.indexOf(b) === -1) continue
      carrossel.push({ bloco: b, tempoSegundos: intervaloGlobal, filiaisSelecionadas: [] })
    }
  }
  // Sem bloco configurado nenhum, cai no carrossel completo padrão.
  if (carrossel.length === 0) {
    for (const b of BLOCOS_VALIDOS)
      carrossel.push({ bloco: b, tempoSegundos: intervaloGlobal, filiaisSelecionadas: [] })
  }
  // Conjunto de filiais selecionadas (todas as juntas dos slides com escolha);
  // vazio = mostra todas (compatibilidade com painéis antigos).
  const filiaisEscolhidas = []
  for (const s of carrossel) {
    if (s.bloco === 'filiais' && s.filiaisSelecionadas && s.filiaisSelecionadas.length > 0) {
      for (const nomeF of s.filiaisSelecionadas) {
        if (filiaisEscolhidas.indexOf(nomeF) === -1) filiaisEscolhidas.push(nomeF)
      }
    }
  }

  // Dados reais das coleções (leitura pública via token; mesmas regras do app).
  const STATUS_ABERTOS = ['Aberto', 'Em Atendimento', 'Escalonado', 'Resolvido', 'Fechado']
  const contagensPorStatus = {}
  for (const s of STATUS_ABERTOS) contagensPorStatus[s] = 0
  const emRisco = []
  const locacoesAlerta = []
  const titulosAbertos = []
  let filiais = []
  // Métricas consolidadas de SLA (bloco "metricas_sla"): global de todos os
  // chamados, semáforo igual ao do bloco Filiais (>=90 ok, 70–89 atencao, <70
  // critico). tempoMedioResolucaoMin = média (resolvido − abertura) dos
  // encerrados com evento de resolução/fechamento datado na timeline.
  const metricasSla = {
    totalEncerrados: 0,
    encerradosNoPrazo: 0,
    slaPercentual: 100,
    semaforo: 'ok',
    emRisco: 0,
    vencidos: 0,
    tempoMedioResolucaoMin: null,
  }
  // SLA cumprido por TIPO de chamado (aditivo, campo "porTipo"): mesma régua do
  // global; tipo sem encerrados → 100 e "ok". Ordenado do pior para o melhor.
  const slaPorTipo = {}
  let somaTempoResolucaoMs = 0
  let qtdTempoResolucao = 0

  // Chamados: contagem por status + SLA em risco (limite 12 linhas por bloco) +
  // acumuladores por CLIENTE para o SLA por filial do bloco "Filiais".
  const slaPorCliente = {}
  try {
    const chamados = $app.findRecordsByFilter('chamados', '', '-aberturaISO', 500, 0)
    for (const c of chamados) {
      const st = c.getString('status')
      if (contagensPorStatus[st] !== undefined) contagensPorStatus[st]++
      const clienteCh = c.getString('cliente') || '—'
      if (st === 'Resolvido' || st === 'Fechado') {
        // Chamado encerrado: conta no SLA da filial — resolvido dentro do prazo
        // ISO quando existe evento de resolução/fechamento na timeline antes do
        // prazo; sem evento, considera cumprido (o prazo era a meta).
        const prazoMs = new Date(c.getString('prazoISO') || '').getTime() || 0
        let resolvidoMs = 0
        try {
          const tl = JSON.parse(c.getString('timeline') || '[]')
          if (Array.isArray(tl)) {
            for (let i = tl.length - 1; i >= 0; i--) {
              const ev = tl[i]
              if (ev && (ev.tipo === 'resolucao' || ev.tipo === 'fechamento') && ev.dataHora) {
                resolvidoMs = new Date(ev.dataHora).getTime() || 0
                break
              }
            }
          }
        } catch (eTl) {
          resolvidoMs = 0
        }
        const noPrazo = prazoMs > 0 && (resolvidoMs === 0 || resolvidoMs <= prazoMs)
        if (!slaPorCliente[clienteCh]) slaPorCliente[clienteCh] = { total: 0, noPrazo: 0 }
        slaPorCliente[clienteCh].total++
        if (noPrazo) slaPorCliente[clienteCh].noPrazo++
        const tipoCh = c.getString('tipo') || 'Sem tipo'
        if (!slaPorTipo[tipoCh]) slaPorTipo[tipoCh] = { total: 0, noPrazo: 0 }
        slaPorTipo[tipoCh].total++
        if (noPrazo) slaPorTipo[tipoCh].noPrazo++
        // Acumula as métricas globais de SLA e o tempo médio de resolução.
        metricasSla.totalEncerrados++
        if (noPrazo) metricasSla.encerradosNoPrazo++
        const aberturaMs = new Date(c.getString('aberturaISO') || '').getTime() || 0
        if (aberturaMs > 0 && resolvidoMs > 0 && resolvidoMs >= aberturaMs) {
          somaTempoResolucaoMs += resolvidoMs - aberturaMs
          qtdTempoResolucao++
        }
      } else {
        const prazo = c.getString('prazoISO') || ''
        const agoraMs = Date.now()
        const restante = prazo ? new Date(prazo).getTime() - agoraMs : 0
        const slaHoras = c.getInt('slaHoras') || 24
        const janela = Math.max(slaHoras * 0.2, 2) * 3600000
        const estado = restante <= 0 ? 'vencido' : restante <= janela ? 'proximo' : 'dentro'
        if (estado !== 'dentro') metricasSla.emRisco++
        if (restante <= 0) metricasSla.vencidos++
        if (estado !== 'dentro' && emRisco.length < 12) {
          emRisco.push({
            numero: c.getString('numero'),
            cliente: c.getString('cliente'),
            tipo: c.getString('tipo'),
            prioridade: c.getString('prioridade'),
            estado: estado,
            restanteMin: Math.floor(restante / 60000),
          })
        }
      }
    }
  } catch (errCh) {
    console.log('paineis_tv: falha ao ler chamados: ' + errCh)
  }
  // Fecha as métricas globais (mesma régua do semáforo do bloco Filiais).
  metricasSla.slaPercentual =
    metricasSla.totalEncerrados > 0
      ? Math.round((metricasSla.encerradosNoPrazo / metricasSla.totalEncerrados) * 100)
      : 100
  metricasSla.semaforo =
    metricasSla.totalEncerrados === 0
      ? 'ok'
      : metricasSla.slaPercentual >= 90
        ? 'ok'
        : metricasSla.slaPercentual >= 70
          ? 'atencao'
          : 'critico'
  metricasSla.tempoMedioResolucaoMin =
    qtdTempoResolucao > 0 ? Math.round(somaTempoResolucaoMs / qtdTempoResolucao / 60000) : null
  // SLA por tipo (campo aditivo "porTipo"): % por tipo de chamado com a mesma
  // régua de semáforo do global, ordenado do pior para o melhor.
  metricasSla.porTipo = Object.keys(slaPorTipo)
    .map((tipo) => {
      const total = slaPorTipo[tipo].total
      const noPrazo = slaPorTipo[tipo].noPrazo
      const percentual = total > 0 ? Math.round((noPrazo / total) * 100) : 100
      const semaforo =
        total === 0 ? 'ok' : percentual >= 90 ? 'ok' : percentual >= 70 ? 'atencao' : 'critico'
      return {
        tipo: tipo,
        slaPercentual: percentual,
        slaTotal: total,
        slaNoPrazo: noPrazo,
        slaSemaforo: semaforo,
      }
    })
    .sort((a, b) => a.slaPercentual - b.slaPercentual)

  // Locações vencendo/vencidas em 7 dias (dataFim dd/mm/aaaa).
  try {
    const locs = $app.findRecordsByFilter('locacoes', 'status != "Encerrado"', '', 200, 0)
    const MS_DIA = 86400000
    const hoje0 = new Date()
    hoje0.setHours(0, 0, 0, 0)
    for (const l of locs) {
      const partes = (l.getString('dataFim') || '').split('/')
      if (partes.length !== 3) continue
      const fim = new Date(
        parseInt(partes[2], 10),
        parseInt(partes[1], 10) - 1,
        parseInt(partes[0], 10),
      )
      if (isNaN(fim.getTime())) continue
      const dias = Math.round((fim.getTime() - hoje0.getTime()) / MS_DIA)
      if (dias <= 7 && locacoesAlerta.length < 12) {
        locacoesAlerta.push({
          cliente: l.getString('cliente'),
          equipamento: l.getString('equipamento'),
          dataFim: l.getString('dataFim'),
          status: l.getString('status'),
          diasRestantes: dias,
        })
      }
    }
    locacoesAlerta.sort((a, b) => a.diasRestantes - b.diasRestantes)
  } catch (errLc) {
    console.log('paineis_tv: falha ao ler locacoes: ' + errLc)
  }

  // Filiais para o rodapé/ticker (nome, cidade, status, chamados abertos) —
  // agora com o SLA da filial já calculado no backend. O agrupamento é pelo
  // CLIENTE da filial (chamados não têm campo de filial; o cliente identifica
  // a unidade no mesmo modelo do mapa de filiais). Regra semáforo:
  // >= 90 verde, 70–89 amarelo, < 70 vermelho; 0 chamados → 100% e "ok".
  try {
    const fil = $app.findRecordsByFilter('filiais', '', 'nome', 50, 0)
    for (const f of fil) {
      const acc = slaPorCliente[f.getString('cliente')]
      const total = acc ? acc.total : 0
      const noPrazo = acc ? acc.noPrazo : 0
      const percentual = total > 0 ? Math.round((noPrazo / total) * 100) : 100
      const semaforo =
        total === 0 ? 'ok' : percentual >= 90 ? 'ok' : percentual >= 70 ? 'atencao' : 'critico'
      filiais.push({
        nome: f.getString('nome'),
        cidade: f.getString('cidade'),
        estado: f.getString('estado'),
        status: f.getString('status'),
        chamadosAbertos: f.getInt('chamadosAbertos'),
        slaPercentual: percentual,
        slaTotal: total,
        slaNoPrazo: noPrazo,
        slaSemaforo: semaforo,
      })
    }
    filiais.sort((a, b) => a.slaPercentual - b.slaPercentual)
  } catch (errFi) {
    console.log('paineis_tv: falha ao ler filiais: ' + errFi)
    filiais = []
  }
  // Filtro de "filas": com filiais marcadas no slide do carrossel, só elas
  // entram na exibição (nome exato da filial; lista vazia = todas).
  if (filiaisEscolhidas.length > 0) {
    filiais = filiais.filter((f) => filiaisEscolhidas.indexOf(f.nome) !== -1)
  }

  // Títulos em aberto/vencidos (bloco financeiro opcional do painel).
  try {
    const tits = $app.findRecordsByFilter('titulos', 'status != "Pago"', 'vencimento', 50, 0)
    for (const t of tits) {
      titulosAbertos.push({
        tipo: t.getString('tipo'),
        descricao: t.getString('descricao'),
        parte: t.getString('parte'),
        valor: t.getFloat('valor'),
        vencimento: t.getString('vencimento'),
        status: t.getString('status'),
      })
    }
  } catch (errTi) {
    console.log('paineis_tv: falha ao ler titulos: ' + errTi)
  }

  e.json(200, {
    ok: true,
    painel: {
      id: rec.id,
      nome: rec.getString('nome'),
      filial: rec.getString('filial'),
      blocos: blocos,
      slides: slides,
      carrossel: carrossel,
      intervaloSegundos: rec.getInt('intervaloSegundos') || 15,
      ativo: rec.getBool('ativo'),
      avisos: rec.getString('avisos'),
      rodape: rec.getString('rodape'),
      corPrimaria: rec.getString('corPrimaria') || null,
      corFundo: rec.getString('corFundo') || null,
      logo: rec.getString('logo') || null,
      logoUrl: rec.getString('logo') ? urlDeArquivo(rec, rec.getString('logo')) : null,
    },
    dados: {
      contagensPorStatus: contagensPorStatus,
      emRisco: emRisco,
      metricasSla: metricasSla,
      locacoesAlerta: locacoesAlerta,
      filiais: filiais,
      titulosAbertos: titulosAbertos,
      geradoEm: new Date().toISOString(),
    },
  })
})
