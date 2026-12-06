// 1750000023_paineis_tv.js — Painel de Gestão à Vista (TV): coleção + seed.
//
// paineis_tv: uma linha por TV/monitor instalado nas filiais. Cada painel tem um
// TOKEN DE EXIBIÇÃO aleatório: a rota pública /tv/{token} só exibe dados com
// token válido — a validação acontece no hook paineis_tv.pb.js (rota pública que
// também carimba ultimoAcesso). Regras de API seguem o padrão da 1750000003:
// leitura APENAS para admin autenticado (a tela /painel-tv lista e gerencia), a
// exibição pública nunca lê a coleção direto, e escrita exclusiva do admin.
// Idempotente: a coleção só é criada se não existir; o seed não duplica.
migrate(
  (app) => {
    const ADMIN = '@request.auth.perfil = "admin"'
    try {
      app.findCollectionByNameOrId('paineis_tv')
    } catch (e) {
      const col = new Collection({
        name: 'paineis_tv',
        type: 'base',
        listRule: ADMIN,
        viewRule: ADMIN,
        createRule: ADMIN,
        updateRule: ADMIN,
        deleteRule: ADMIN,
        fields: [
          { name: 'nome', type: 'text', required: true, max: 80 },
          { name: 'filial', type: 'text', max: 120 },
          { name: 'blocos', type: 'json', maxSize: 2000000 },
          { name: 'intervaloSegundos', type: 'number', onlyInt: true },
          { name: 'ativo', type: 'bool' },
          { name: 'token', type: 'text', required: true, max: 64 },
          { name: 'ultimoAcesso', type: 'text', max: 20 },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_paineis_tv_token ON paineis_tv (token)'],
      })
      app.save(col)
    }

    // Seed idempotente — painel "Matriz SP" para o admin já ver a TV funcionando.
    const existentes = app.findRecordsByFilter('paineis_tv', 'nome = "Matriz SP"', '', 1, 0)
    if (existentes.length === 0) {
      const colRef = app.findCollectionByNameOrId('paineis_tv')
      const seed = new Record(colRef)
      seed.set('nome', 'Matriz SP')
      seed.set('filial', 'Matriz SP')
      seed.set(
        'blocos',
        JSON.stringify(['atendimento', 'sla', 'locacoes', 'financeiro', 'filiais']),
      )
      seed.set('intervaloSegundos', 15)
      seed.set('ativo', true)
      seed.set('token', '4f8a2c1e9b7d3a5f6e0c8b2d4a6f1e3c')
      seed.set('ultimoAcesso', '')
      app.save(seed)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('paineis_tv'))
    } catch (e) {}
  },
)
