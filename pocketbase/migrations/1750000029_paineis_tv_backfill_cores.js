/// <reference path="../pb_data/types.d.ts" />
/**
 * Backfill idempotente das cores do Painel TV: qualquer painel sem cor
 * gravada recebe o padrão da identidade IARX (#0B1220 / #4A7EB5).
 * Reaproveita a migração 1750000028_paineis_tv_visual.js, que em instância
 * anterior aplicou o backfill antes de a coleção existir (no-op silencioso).
 */
migrate(
  (app) => {
    const colecao = app.findCollectionByNameOrId('paineis_tv')
    if (!colecao) return

    const registros = app.findRecordsByFilter(
      colecao.id,
      'corPrimaria = "" || corFundo = ""',
      '',
      0,
      0,
    )
    for (const rec of registros) {
      if (!rec.getString('corPrimaria')) rec.set('corPrimaria', '#4A7EB5')
      if (!rec.getString('corFundo')) rec.set('corFundo', '#0B1220')
      app.save(rec)
    }
  },
  (app) => {
    // rollback: não remove cores de painéis (adição de dados, não de schema)
  },
)
