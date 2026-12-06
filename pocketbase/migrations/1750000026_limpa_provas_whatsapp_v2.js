// 1750000026_limpa_provas_whatsapp_v2.js
//
// Remove SÓ o que a prova v2 (05/12/2026) gravou no backend de produção do 81073:
//   - mensagens com evolutionId começando em "PROVA-"
//   - conversas dos telefones usados exclusivamente por essas provas
// Não toca em dado do dono: as conversas 558393013990 (real), 558499650506 e
// 558399999999 (teste antigo) ficam — nelas, só saem as linhas marcadas como prova.
migrate(
  (app) => {
    let removidas = 0
    try {
      const msgs = app.findRecordsByFilter('whatsapp_mensagens', '', '', 3000, 0)
      for (const m of msgs) {
        if (m.getString('evolutionId').startsWith('PROVA-')) {
          try {
            app.delete(m)
            removidas++
          } catch (e) {}
        }
      }
    } catch (e) {
      console.log('limpa_provas_v2: mensagens: ' + e)
    }
    // Conversas criadas só pelas provas (telefones que não existem na base real)
    const telefonesProva = [
      '5500000000555',
      '5500000000777',
      '5500000000123',
      '5500000000001',
      '5500000000009',
    ]
    for (const tel of telefonesProva) {
      try {
        const convs = app.findRecordsByFilter(
          'whatsapp_conversas',
          'telefone = "' + tel + '"',
          '',
          10,
          0,
        )
        for (const c of convs) {
          try {
            app.delete(c)
          } catch (e) {}
        }
      } catch (e) {}
    }
    console.log('limpa_provas_v2: ' + removidas + ' mensagem(ns) removida(s)')
  },
  (app) => {},
)
