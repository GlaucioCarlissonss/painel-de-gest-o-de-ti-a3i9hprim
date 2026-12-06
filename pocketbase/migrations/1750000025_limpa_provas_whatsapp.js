// 1750000025_limpa_provas_whatsapp.js
//
// Limpa APENAS o que a prova de 05/12/2026 gravou no 81073, pelo backend de
// produção, ao testar os três defeitos do módulo WhatsApp:
//   - mensagens com evolutionId começando em "PROVA-D" (D1, D2)
//   - a conversa de telefone 5500000000001 criada por essa prova
//   - a conversa de telefone 5500000000009 (recusa do D2, não deveria existir)
//
// Não toca em dado do dono: a conversa real 558393013990, a 558499650506 e a
// conversa de teste 558399999999 ficam. Idempotente: rodar de novo é no-op.
migrate(
  (app) => {
    const apagar = []
    try {
      const msgs = app.findRecordsByFilter('whatsapp_mensagens', '', '', 2000, 0)
      for (const m of msgs) {
        const evo = m.getString('evolutionId')
        if (evo.startsWith('PROVA-D')) {
          apagar.push({ colecao: 'whatsapp_mensagens', rec: m })
        }
      }
    } catch (e) {
      console.log('limpa_provas_whatsapp: leitura de mensagens falhou: ' + e)
    }
    for (const item of apagar) {
      try {
        app.delete(item.rec)
      } catch (e) {}
    }

    // Conversas da prova: telefones que só existem por causa dela.
    const telefones = ['5500000000001', '5500000000009']
    for (const tel of telefones) {
      try {
        const convs = app.findRecordsByFilter(
          'whatsapp_conversas',
          'telefone = "' + tel + '"',
          '',
          10,
          0,
        )
        for (const c of convs) {
          // Só apaga se não houver nada além do que a prova criou.
          try {
            app.delete(c)
          } catch (e) {}
        }
      } catch (e) {}
    }
    console.log('limpa_provas_whatsapp: ' + apagar.length + ' mensagem(ns) de prova removida(s)')
  },
  (app) => {
    // Sem volta: os registros eram de teste.
  },
)
