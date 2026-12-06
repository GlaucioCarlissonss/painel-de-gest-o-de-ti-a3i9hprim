// Migração 1750000031 — complementa o módulo de Alertas de SLA via WhatsApp
// (migração 1750000030 criou as coleções). Idempotente: adiciona só o que falta.
//
//   alertas_sla_config: campo "tipos" (JSON array com subconjunto de
//     ["risco","vencido"]) — quais alertas o cron envia. Padrão ["risco","vencido"].
//     Também garante o seed da linha única de config (se a coleção existir vazia).
//   alertas_sla_log: campos "chamadoNumero" e "cliente" (texto) para o log visual
//     mostrar o número do chamado sem joins.
migrate(
  (app) => {
    // ------------------- alertas_sla_config: campo tipos -------------------
    let cfg = null
    try {
      cfg = app.findCollectionByNameOrId('alertas_sla_config')
    } catch (_) {
      cfg = null
    }
    if (cfg && !cfg.fields.getByName('tipos')) {
      cfg.fields.add(new TextField({ name: 'tipos', required: false, max: 60 }))
      app.save(cfg)
    }

    // Seed idempotente da linha única de configuração.
    try {
      app.findFirstRecordByFilter('alertas_sla_config', 'id != ""')
    } catch (_) {
      const rec = new Record(app.findCollectionByNameOrId('alertas_sla_config'))
      rec.set('ativo', true)
      rec.set('destinatarios', '[]')
      rec.set('enviarTecnicos', false)
      rec.set('horario', '')
      rec.set('tipos', '["risco","vencido"]')
      app.save(rec)
      console.log('seed alertas_sla_config: linha única criada (ativo, tipos padrão)')
    }

    // Backfill: linha existente sem "tipos" → padrão completo.
    try {
      const recCfg = app.findFirstRecordByFilter('alertas_sla_config', 'id != ""')
      if (recCfg && !recCfg.getString('tipos')) {
        recCfg.set('tipos', '["risco","vencido"]')
        app.save(recCfg)
      }
    } catch (_) {}

    // ------------------- alertas_sla_log: campos do log visual -------------------
    let log = null
    try {
      log = app.findCollectionByNameOrId('alertas_sla_log')
    } catch (_) {
      log = null
    }
    if (log && !log.fields.getByName('chamadoNumero')) {
      log.fields.add(new TextField({ name: 'chamadoNumero', required: false, max: 20 }))
      app.save(log)
    }
    if (log && !log.fields.getByName('cliente')) {
      log.fields.add(new TextField({ name: 'cliente', required: false, max: 120 }))
      app.save(log)
    }
  },
  (app) => {
    try {
      const c = app.findCollectionByNameOrId('alertas_sla_config')
      if (c.fields.getByName('tipos')) c.fields.removeByName('tipos')
      app.save(c)
    } catch (_) {}
    try {
      const l = app.findCollectionByNameOrId('alertas_sla_log')
      for (const f of ['chamadoNumero', 'cliente']) {
        if (l.fields.getByName(f)) l.fields.removeByName(f)
      }
      app.save(l)
    } catch (_) {}
  },
)
