// Migração Fase 11b — backfill de `created` das coleções base.
// Complemento da 1750000004: os registros criados antes de os campos autodate
// existirem ficaram com `created` NULL/vazio, e atribuir a um campo autodate
// via Record é ignorado no save — o valor correto entra por SQL direto (dbx).
// Sem isso, a ordenação por `-created` (usada pelo app) lista os registros em
// ordem indefinida. Idempotente: só toca linhas com created nulo/vazio/zerado.

migrate(
  (app) => {
    const dataMigracao = new Date().toISOString().replace('T', ' ').replace('Z', ' +0000')
    const colecoes = [
      'clientes',
      'equipamentos',
      'locacoes',
      'tecnicos',
      'chamados',
      'filiais',
      'titulos',
    ]
    for (const nome of colecoes) {
      app
        .db()
        .newQuery(
          'UPDATE ' +
            nome +
            ' SET created = {:d} ' +
            "WHERE created IS NULL OR created = '' OR created LIKE '0001%'",
        )
        .bind({ d: dataMigracao })
        .execute()
    }
  },
  (app) => {
    // Rollback: nada a reverter (backfill de datas).
    return
  },
)
