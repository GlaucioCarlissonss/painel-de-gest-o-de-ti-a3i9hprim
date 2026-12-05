// Completa o Módulo de Integração API (migração 1750000009 criou as coleções
// chaves_api e log_api SEM campos — o deploy quebrou antes de aplicá-los).
// Esta migração é idempotente: adiciona os campos que faltam, os índices e
// semeia a chave de demonstração "N8N Automações".
//
// A chave demo é determinística (derivada de um texto fixo via sha256) para o
// seed ser reexecutável em qualquer cópia do projeto; valor exibido na tela de
// log de deploy apenas para conferência do teste.
migrate(
  (app) => {
    /* --------------------------- chaves_api: campos --------------------------- */
    const chaves = app.findCollectionByNameOrId('chaves_api')
    if (!chaves.fields.getByName('nome')) {
      chaves.fields.add(new TextField({ name: 'nome', max: 120 }))
    }
    if (!chaves.fields.getByName('prefixo')) {
      chaves.fields.add(new TextField({ name: 'prefixo', max: 12 }))
    }
    if (!chaves.fields.getByName('chaveHash')) {
      chaves.fields.add(new TextField({ name: 'chaveHash', max: 200 }))
    }
    if (!chaves.fields.getByName('ativo')) {
      chaves.fields.add(new BoolField({ name: 'ativo' }))
    }
    if (!chaves.fields.getByName('ultimoUso')) {
      chaves.fields.add(new TextField({ name: 'ultimoUso', max: 40 }))
    }
    chaves.addIndex('idx_chaves_api_prefixo', false, 'prefixo', '')
    app.save(chaves)

    /* ---------------------------- log_api: campos ---------------------------- */
    const log = app.findCollectionByNameOrId('log_api')
    if (!log.fields.getByName('chaveNome')) {
      log.fields.add(new TextField({ name: 'chaveNome', max: 120 }))
    }
    if (!log.fields.getByName('metodo')) {
      log.fields.add(new TextField({ name: 'metodo', max: 10 }))
    }
    if (!log.fields.getByName('rota')) {
      log.fields.add(new TextField({ name: 'rota', max: 200 }))
    }
    if (!log.fields.getByName('status')) {
      log.fields.add(new NumberField({ name: 'status', onlyInt: true }))
    }
    if (!log.fields.getByName('payloadResumido')) {
      log.fields.add(new TextField({ name: 'payloadResumido', max: 500 }))
    }
    if (!log.fields.getByName('resposta')) {
      log.fields.add(new TextField({ name: 'resposta', max: 300 }))
    }
    app.save(log)

    /* ------------------------ seed: chave demonstração ------------------------ */
    // Valor fixo derivado do projeto: "sd-iarx-n8n-demo-chave-2026".
    // Só cria se ainda não existir nenhuma chave com esse nome.
    const VALOR_DEMO = 'sd-iarx-n8n-demo-chave-2026'
    let jaExiste = false
    try {
      app.findFirstRecordByFilter('chaves_api', 'nome = {:n}', { n: 'N8N Automações' })
      jaExiste = true
    } catch (_) {
      // não existe — cria abaixo
    }
    if (!jaExiste) {
      const rec = new Record(chaves)
      rec.set('nome', 'N8N Automações')
      rec.set('prefixo', VALOR_DEMO.slice(0, 8))
      rec.set('chaveHash', $security.sha256(VALOR_DEMO))
      rec.set('ativo', true)
      app.save(rec)
      console.log('seed chaves_api: chave de demonstração "N8N Automações" criada')
    }
  },
  (app) => {
    // Rollback: remove campos adicionados e a chave demo.
    try {
      const rec = app.findFirstRecordByFilter('chaves_api', 'nome = {:n}', { n: 'N8N Automações' })
      app.delete(rec)
    } catch (_) {}
    try {
      const log = app.findCollectionByNameOrId('log_api')
      for (const f of ['chaveNome', 'metodo', 'rota', 'status', 'payloadResumido', 'resposta']) {
        if (log.fields.getByName(f)) log.fields.removeByName(f)
      }
      app.save(log)
    } catch (_) {}
    try {
      const chaves = app.findCollectionByNameOrId('chaves_api')
      chaves.removeIndex('idx_chaves_api_prefixo')
      for (const f of ['nome', 'prefixo', 'chaveHash', 'ativo', 'ultimoUso']) {
        if (chaves.fields.getByName(f)) chaves.fields.removeByName(f)
      }
      app.save(chaves)
    } catch (_) {}
  },
)
