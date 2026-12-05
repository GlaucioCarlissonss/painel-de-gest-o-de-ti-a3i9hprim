/// Rota pública de FAQ — POST /backend/v1/faq/responder
///
/// Recebe { pergunta, categoria? } e responde com a melhor FAQ da coleção
/// `faq` (match por palavras-chave + similaridade de tokens, sem IA externa).
/// Se `categoria` for "plataforma", prioriza FAQs dessa categoria (widget
/// interno de suporte); senão busca em todas.
///
/// Corpo via e.requestInfo().body (e.request.body é ReadCloser no JSVM).

routerAdd('POST', '/backend/v1/faq/responder', (e) => {
  let dados = {}
  try {
    dados = e.requestInfo().body || {}
  } catch (_) {
    dados = {}
  }
  const pergunta = String((dados && dados.pergunta) || '').trim()
  const categoria = String((dados && dados.categoria) || '').trim()
  if (!pergunta) {
    return e.json(400, { ok: false, erro: 'Informe a pergunta.' })
  }

  const normalizar = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  const stop = new Set([
    'como',
    'qual',
    'quais',
    'que',
    'o',
    'a',
    'os',
    'as',
    'de',
    'da',
    'do',
    'para',
    'por',
    'em',
    'no',
    'na',
    'nos',
    'nas',
    'um',
    'uma',
    'e',
    'é',
    'eu',
    'meu',
    'minha',
    'voce',
    'você',
    'pode',
    'posso',
    'quero',
    'quero',
    'onde',
    'quando',
    'tem',
    'ter',
    'ser',
    'sao',
    'são',
    'se',
    'com',
    'mais',
  ])

  const tokens = normalizar(pergunta)
    .split(' ')
    .filter((t) => t.length > 2 && !stop.has(t))
  if (tokens.length === 0) tokens.push(...normalizar(pergunta).split(' ').filter(Boolean))

  let faqs = []
  try {
    faqs = $app.findRecordsByFilter('faq', '', 'ordem', 100)
  } catch (_) {
    faqs = []
  }
  if (faqs.length === 0) {
    return e.json(200, {
      ok: true,
      resposta:
        'Ainda não tenho resposta para isso aqui — mas nossa equipe tem! Abra um chamado pelo portal do cliente ou fale com o suporte.',
      semMatch: true,
      sugestoes: [],
    })
  }

  let melhor = null
  let melhorNota = 0
  for (const f of faqs) {
    const chaves = normalizar(f.getString('palavrasChave')).split(' ').filter(Boolean)
    const perguntaTokens = normalizar(f.getString('pergunta'))
      .split(' ')
      .filter((t) => !stop.has(t) && t.length > 2)
    let nota = 0
    for (const t of tokens) {
      for (const c of chaves) {
        if (c === t) nota += 3
        else if (c.indexOf(t) === 0 || t.indexOf(c) === 0) nota += 2
        else if (c.includes(t) || t.includes(c)) nota += 1
      }
      for (const p of perguntaTokens) {
        if (p === t) nota += 2
        else if (p.indexOf(t) === 0 || t.indexOf(p) === 0) nota += 1
      }
    }
    if (categoria && f.getString('categoria') === categoria) nota *= 1.5
    if (nota > melhorNota) {
      melhorNota = nota
      melhor = f
    }
  }

  const sugestoes = faqs
    .filter((f) => !melhor || f.id !== melhor.id)
    .slice(0, 4)
    .map((f) => f.getString('pergunta'))

  if (!melhor || melhorNota < 3) {
    return e.json(200, {
      ok: true,
      resposta:
        'Ainda não tenho resposta para isso aqui — mas nossa equipe tem! Abra um chamado pelo portal do cliente ou fale com o suporte.',
      semMatch: true,
      sugestoes,
    })
  }

  return e.json(200, {
    ok: true,
    resposta: melhor.getString('resposta'),
    pergunta: melhor.getString('pergunta'),
    categoria: melhor.getString('categoria'),
    semMatch: false,
    sugestoes,
  })
})
