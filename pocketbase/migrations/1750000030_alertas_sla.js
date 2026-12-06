/// Migração 1750000030 — coleções do módulo de Alertas de SLA via WhatsApp.
/// Roda depois de 1750000029. Padrão das migrações existentes (idempotente).
///
/// Coleções criadas:
///   • alertas_sla_config — config GLOBAL única: ativo (bool, default true),
///     destinatarios (JSON array de números, ex.: 5511999998888),
///     enviarTecnicos (bool) e horario (janela opcional "08:00-18:00",
///     horário local America/Sao_Paulo avaliada no hook).
///   • alertas_sla_log — um registro por envio: quandoISO (texto local SP,
///     chave de ordenação — coleções antigas do projeto usam esse padrão),
///     chamado, tipo (risco/vencido/teste), destinatario, mensagem,
///     enviado (bool) e erro (texto opcional). Nunca falha em silêncio.
///
/// Regras de API: null em tudo — leitura/escrita só pelas rotas do hook
/// whatsapp.pb.js (/backend/v1/alertas-sla/*, só admin), como nos painéis TV.
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // alertas_sla_config — única linha global (seed idempotente)
    // ------------------------------------------------------------------
    let colCfg = null
    try {
      colCfg = app.findCollectionByNameOrId('alertas_sla_config')
    } catch (_) {
      colCfg = null
    }
    if (!colCfg) {
      colCfg = new Collection({
        name: 'alertas_sla_config',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'ativo', type: 'bool', required: false },
          { name: 'destinatarios', type: 'text', required: false },
          { name: 'enviarTecnicos', type: 'bool', required: false },
          { name: 'horario', type: 'text', required: false, max: 11 },
        ],
        indexes: [],
      })
      app.save(colCfg)
      const rec = new Record(app.findCollectionByNameOrId('alertas_sla_config'))
      rec.set('ativo', true)
      rec.set('destinatarios', '[]')
      rec.set('enviarTecnicos', false)
      rec.set('horario', '')
      app.save(rec)
    }

    // ------------------------------------------------------------------
    // alertas_sla_log — histórico de envios (dedup consulta esta coleção)
    // ------------------------------------------------------------------
    let colLog = null
    try {
      colLog = app.findCollectionByNameOrId('alertas_sla_log')
    } catch (_) {
      colLog = null
    }
    if (!colLog) {
      colLog = new Collection({
        name: 'alertas_sla_log',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'quandoISO', type: 'text', required: false, max: 19 },
          { name: 'chamado', type: 'text', required: true, max: 40 },
          { name: 'tipo', type: 'text', required: true, max: 10 },
          { name: 'destinatario', type: 'text', required: true, max: 20 },
          { name: 'mensagem', type: 'text', required: false, max: 600 },
          { name: 'enviado', type: 'bool', required: false },
          { name: 'erro', type: 'text', required: false, max: 400 },
        ],
        indexes: [],
      })
      app.save(colLog)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('alertas_sla_log'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('alertas_sla_config'))
    } catch (_) {}
  },
)
