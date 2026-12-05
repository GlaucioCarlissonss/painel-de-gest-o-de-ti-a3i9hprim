// Coleções do Módulo de Integração API:
// - chaves_api: chaves de acesso externas (N8N etc.), com hash da chave.
// - log_api: log de todas as chamadas recebidas no endpoint /backend/v1/api/*.
// Regras fechadas: nenhuma operação pelo SDK público (null = só superuser/
// backend). Tudo é lido/gravado apenas pelos pb_hooks, que rodam com
// privilégios de superuser.
migrate(
  (app) => {
    /* ------------------------------ chaves_api ------------------------------ */
    let criarChaves = false
    try {
      app.findCollectionByNameOrId('chaves_api')
    } catch {
      criarChaves = true
    }
    if (criarChaves) {
      const chaves = new Collection({
        name: 'chaves_api',
        type: 'base',
        fields: [
          new TextField({ name: 'nome', max: 120 }),
          new TextField({ name: 'prefixo', max: 12 }),
          new TextField({ name: 'chaveHash', max: 200 }),
          new BoolField({ name: 'ativo' }),
          new AutodateField({ name: 'created', onCreate: true }),
          new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
        ],
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
      })
      app.save(chaves)
    }

    /* -------------------------------- log_api ------------------------------- */
    let criarLog = false
    try {
      app.findCollectionByNameOrId('log_api')
    } catch {
      criarLog = true
    }
    if (criarLog) {
      const log = new Collection({
        name: 'log_api',
        type: 'base',
        fields: [
          new TextField({ name: 'chaveNome', max: 120 }),
          new TextField({ name: 'metodo', max: 10 }),
          new TextField({ name: 'rota', max: 200 }),
          new NumberField({ name: 'status', onlyInt: true }),
          new TextField({ name: 'payloadResumido', max: 500 }),
          new TextField({ name: 'resposta', max: 300 }),
          new AutodateField({ name: 'created', onCreate: true }),
        ],
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
      })
      app.save(log)
    }
  },
  (app) => {
    // Rollback: remove as duas coleções (módulo inteiro sai de cena).
    for (const nome of ['log_api', 'chaves_api']) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (e) {
        // já ausente
      }
    }
  },
)
