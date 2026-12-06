// Migração 1750000032 — notificação ao CLIENTE quando o SLA do chamado vence.
// Idempotente: adiciona só o que falta.
//
//   alertas_sla_config: campo bool "notificarCliente" (padrão false) — quando
//     true (e os alertas gerais ativos), o cron envia WhatsApp ao telefone do
//     cliente do chamado vencido, com mensagem própria e dedup pelo
//     alertas_sla_log com tipo "cliente_vencido".
//   (clientes.contato_telefone já existe desde 1750000001 — sem campo novo.)
migrate(
  (app) => {
    let cfg = null
    try {
      cfg = app.findCollectionByNameOrId('alertas_sla_config')
    } catch (_) {
      cfg = null
    }
    if (!cfg) return

    // Campo novo (sempre false por padrão — opt-in do admin).
    if (!cfg.fields.getByName('notificarCliente')) {
      cfg.fields.add(new BoolField({ name: 'notificarCliente' }))
      app.save(cfg)
    }

    // Backfill idempotente: linha existente sem valor → false (desligado).
    try {
      const recCfg = app.findFirstRecordByFilter('alertas_sla_config', 'id != ""')
      if (recCfg && !recCfg.getBool('notificarCliente')) {
        recCfg.set('notificarCliente', false)
        app.save(recCfg)
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const c = app.findCollectionByNameOrId('alertas_sla_config')
      if (c.fields.getByName('notificarCliente')) c.fields.removeByName('notificarCliente')
      app.save(c)
    } catch (_) {}
  },
)
