// Migração 1750000033 — Vínculo de chamados ao cliente por ID.
// Adiciona o campo relation `clienteId` (→ coleção `clientes`) na coleção
// `chamados` e backfila os registros existentes resolvendo o cliente pelo
// campo antigo `cliente` (nome em texto livre). O campo `cliente` continua
// populado por compatibilidade (telas, hooks e N8N ainda o exibem/mandam).
//
// Idempotente: se o campo já existir, a parte estrutural é pulada; o backfill
// só toca registros com clienteId vazio e nome conhecido.
migrate(
  (app) => {
    const colecao = app.findCollectionByNameOrId('chamados')
    let campo = colecao.fields.getByName('clienteId')
    if (!campo) {
      colecao.fields.add(
        new Field({
          name: 'clienteId',
          type: 'relation',
          required: false,
          maxSelect: 1,
          collectionId: app.findCollectionByNameOrId('clientes').id,
          cascadeDelete: false,
        }),
      )
      app.save(colecao)
    }

    // Backfill: para cada chamado sem clienteId, casa o nome com o cadastro.
    const clientes = app.findRecordsByFilter('clientes', '', '', 0, 0)
    const porNome = {}
    for (const c of clientes) porNome[c.getString('nome')] = c.id

    let lote = []
    let offset = 0
    const tamanho = 200
    while (true) {
      lote = app.findRecordsByFilter('chamados', 'clienteId = ""', '', tamanho, offset)
      if (lote.length === 0) break
      for (const ch of lote) {
        const nome = ch.getString('cliente')
        const id = porNome[nome]
        if (id) {
          ch.set('clienteId', id)
          app.save(ch)
        }
      }
      if (lote.length < tamanho) break
      offset += lote.length
    }
  },
  (app) => {
    // Reversão: apenas remove o campo (o backfill não é desfeito — não destrutivo).
    const colecao = app.findCollectionByNameOrId('chamados')
    if (colecao.fields.getByName('clienteId')) {
      colecao.fields.removeByName('clienteId')
      app.save(colecao)
    }
  },
)
