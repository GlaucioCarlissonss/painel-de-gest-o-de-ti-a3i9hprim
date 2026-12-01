// Migração Fase 11 — correção crítica da coleção `locacoes` (erro 400 em toda
// listagem). Causa raiz: as coleções base foram criadas na migração
// 1750000001 via `new Collection` SEM os campos de sistema autodate
// (created/updated). O frontend ordena a lista de locações por `-created`
// (fetchLocacoes), e ordenar por um campo inexistente devolve 400 — mesmo para
// superusuário. Como a carga inicial usa Promise.all com todas as coleções, um
// 400 em `locacoes` deixava dashboard, Kanban, fila, portal, relatórios e
// painel TV todos vazios.
//
// Esta migração adiciona os campos autodate que faltam em TODAS as coleções
// base (corrige o 400 imediato e o problema latente das demais) e preenche
// created/updated dos registros existentes com a data da migração, para que a
// ordenação não misture datas zeradas.
// Idempotente: cada campo só é adicionado quando não existe, e o backfill só
// toca registros com created/updated zerados.

migrate(
  (app) => {
    const ZERO = '0001-01-01 00:00:00.000Z'
    // DateTime no JSVM aceita a string no formato do PocketBase
    // ("yyyy-MM-dd HH:mm:ss.SSS Z"); montamos a partir do ISO UTC.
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
      const c = app.findCollectionByNameOrId(nome)

      let temCreated = false
      let temUpdated = false
      try {
        temCreated = !!c.fields.getByName('created')
      } catch (e) {
        temCreated = false
      }
      try {
        temUpdated = !!c.fields.getByName('updated')
      } catch (e) {
        temUpdated = false
      }

      if (!temCreated) {
        c.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
      }
      if (!temUpdated) {
        c.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
      }
      app.save(c)

      // Backfill: registros criados antes dos campos existirem ficaram com a
      // data zero; datamos com a migração para a ordenação ficar coerente.
      // Via SQL direto (dbx): atribuir a um campo autodate via Record é
      // ignorado no save — o campo recalcula o valor e o set se perde.
      if (!temCreated || !temUpdated) {
        app
          .db()
          .newQuery(
            'UPDATE ' +
              nome +
              ' SET created = {:d}, updated = {:d} ' +
              "WHERE created IS NULL OR created = '' OR created LIKE '0001%'",
          )
          .bind({ d: dataMigracao })
          .execute()
      }
    }
  },
  (app) => {
    // Rollback: não remove os campos — created/updated passam a ser parte da
    // estrutura esperada pelo app (removê-los recriaria o erro 400).
    return
  },
)
