// 1750000021_whatsapp_instancia.js — WhatsApp por cliente (Fase 3, C+D).
//
// O módulo nasceu com UMA instância fixa ('iarx-service-desk') escrita no hook:
// mensagem que chegasse de outro número era gravada como se fosse do desk de TI.
// Agora a instância viaja com a conversa e com a mensagem, e o cliente é
// resolvido por `clientes.whatsapp_instancia`.
//
// 1) clientes.whatsapp_instancia — qual instância da Evolution atende o cliente.
// 2) whatsapp_conversas.instancia + .cliente_id — de qual número veio e de quem é.
// 3) whatsapp_mensagens.instancia.
// 4) Índices (a coleção não tinha NENHUM):
//    - conversa única por (instancia, telefone), parcial: as linhas antigas têm
//      instancia vazia e não podem colidir entre si.
//    - mensagem única por evolutionId, parcial (webhook-teste grava sem id).
//    - busca por telefone e por data da última mensagem.
//
// A instância atual (iarx-service-desk) continua valendo: as rotas usam
// 'iarx-service-desk' como padrão quando o cliente não tem instância própria.
migrate(
  (app) => {
    // ---- 1) clientes ----
    const clientes = app.findCollectionByNameOrId('clientes')
    if (!clientes.fields.getByName('whatsapp_instancia')) {
      clientes.fields.add(new TextField({ name: 'whatsapp_instancia', max: 80 }))
    }
    app.save(clientes)

    // ---- 2) conversas ----
    const conversas = app.findCollectionByNameOrId('whatsapp_conversas')
    if (!conversas.fields.getByName('instancia')) {
      conversas.fields.add(new TextField({ name: 'instancia', max: 80 }))
    }
    if (!conversas.fields.getByName('cliente_id')) {
      conversas.fields.add(
        new RelationField({
          name: 'cliente_id',
          collectionId: app.findCollectionByNameOrId('clientes').id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
    }
    conversas.addIndex('idx_wa_conv_inst_tel', true, 'instancia, telefone', "instancia != ''")
    conversas.addIndex('idx_wa_conv_tel', false, 'telefone', '')
    conversas.addIndex('idx_wa_conv_ultima', false, 'ultimaMensagemISO', '')
    app.save(conversas)

    // ---- 3) mensagens ----
    const mensagens = app.findCollectionByNameOrId('whatsapp_mensagens')
    if (!mensagens.fields.getByName('instancia')) {
      mensagens.fields.add(new TextField({ name: 'instancia', max: 80 }))
    }
    mensagens.addIndex('idx_wa_msg_evolution', true, 'evolutionId', "evolutionId != ''")
    mensagens.addIndex('idx_wa_msg_conversa', false, 'conversaId', '')
    app.save(mensagens)
  },
  (app) => {
    const mensagens = app.findCollectionByNameOrId('whatsapp_mensagens')
    try {
      mensagens.removeIndex('idx_wa_msg_evolution')
      mensagens.removeIndex('idx_wa_msg_conversa')
    } catch (_) {}
    try {
      mensagens.fields.removeByName('instancia')
    } catch (_) {}
    app.save(mensagens)

    const conversas = app.findCollectionByNameOrId('whatsapp_conversas')
    try {
      conversas.removeIndex('idx_wa_conv_inst_tel')
      conversas.removeIndex('idx_wa_conv_tel')
      conversas.removeIndex('idx_wa_conv_ultima')
    } catch (_) {}
    try {
      conversas.fields.removeByName('instancia')
      conversas.fields.removeByName('cliente_id')
    } catch (_) {}
    app.save(conversas)

    const clientes = app.findCollectionByNameOrId('clientes')
    try {
      clientes.fields.removeByName('whatsapp_instancia')
    } catch (_) {}
    app.save(clientes)
  },
)
