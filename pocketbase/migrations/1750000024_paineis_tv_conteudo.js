// 1750000024_paineis_tv_conteudo.js — completa o painel de TV (round anterior
// parou antes do QA): campos de conteúdo editável pelo admin (avisos e rodapé),
// mais o seed idempotente do painel padrão "Matriz SP" (caso a 1750000023 tenha
// rodado sem o seed ou o painel tenha sido excluído). Idempotente: só cria o
// registro se o nome ainda não existe.
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('paineis_tv')
      let mudou = false
      try {
        col.fields.getByName('avisos')
      } catch (e) {
        col.fields.add(new TextField({ name: 'avisos', required: false, max: 2000 }))
        mudou = true
      }
      try {
        col.fields.getByName('rodape')
      } catch (e) {
        col.fields.add(new TextField({ name: 'rodape', required: false, max: 300 }))
        mudou = true
      }
      if (mudou) app.save(col)
    } catch (e) {
      // Coleção ausente (nunca deveria: 1750000023 cria) — nada a fazer aqui.
    }

    // Seed idempotente do painel padrão com o conteúdo de avisos inicial.
    const existentes = app.findRecordsByFilter('paineis_tv', 'nome = "Matriz SP"', '', 1, 0)
    if (existentes.length === 0) {
      const colRef = app.findCollectionByNameOrId('paineis_tv')
      const seed = new Record(colRef)
      seed.set('nome', 'Matriz SP')
      seed.set('filial', 'Matriz SP')
      seed.set('blocos', JSON.stringify(['atendimento', 'sla', 'locacoes', 'avisos']))
      seed.set('intervaloSegundos', 15)
      seed.set('ativo', true)
      seed.set('token', '4f8a2c1e9b7d3a5f6e0c8b2d4a6f1e3c')
      seed.set(
        'avisos',
        'Bem-vindo ao Service Desk IARX. Em caso de incidente, abra um chamado no Portal do Cliente ou acione o suporte interno no ramal 2100.',
      )
      seed.set(
        'rodape',
        'Central de Serviços IARX · Gestão à Vista · dados atualizados a cada 45 segundos',
      )
      seed.set('ultimoAcesso', '')
      app.save(seed)
    }
  },
  (app) => {
    // Down: remove os campos adicionados (o seed permanece — dados do usuário).
    try {
      const col = app.findCollectionByNameOrId('paineis_tv')
      try {
        col.fields.removeByName('avisos')
        col.fields.removeByName('rodape')
        app.save(col)
      } catch (e2) {}
    } catch (e) {}
  },
)
