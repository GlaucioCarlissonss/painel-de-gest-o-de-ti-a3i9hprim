// 1750000022_limpa_provas_fase3.js — remove as conversas/mensagens de teste que
// as provas da Fase 3 criaram nesta base (telefones usados só no teste, com
// evolutionId 'TI-D-*'). Nenhuma conversa real do dono é tocada.
migrate(
  (app) => {
    var msgs = 0
    var convs = 0
    try {
      var m = app.findRecordsByFilter('whatsapp_mensagens', 'evolutionId ~ "TI-D-"', '', 200, 0)
      for (var i = 0; i < m.length; i++) {
        app.delete(m[i])
        msgs += 1
      }
    } catch (err) {
      console.log('[1750000022] mensagens: ' + err)
    }
    // Conversas criadas pelas provas: telefones de teste com as instâncias novas
    // e nenhuma mensagem restante.
    try {
      var alvos = ['558393013990', '558499650506']
      for (var t = 0; t < alvos.length; t++) {
        var cs = app.findRecordsByFilter(
          'whatsapp_conversas',
          'telefone = "' +
            alvos[t] +
            '" && (instancia = "grupo-bhc" || instancia = "iarx-service-desk")',
          '',
          50,
          0,
        )
        for (var c = 0; c < cs.length; c++) {
          var restantes = app.findRecordsByFilter(
            'whatsapp_mensagens',
            'conversaId = "' + cs[c].id + '"',
            '',
            1,
            0,
          )
          if (restantes.length === 0) {
            app.delete(cs[c])
            convs += 1
          }
        }
      }
    } catch (err2) {
      console.log('[1750000022] conversas: ' + err2)
    }
    console.log('[1750000022] mensagens=' + msgs + ' conversas=' + convs)
  },
  (app) => {
    console.log('[1750000022] rollback: provas não voltam')
  },
)
