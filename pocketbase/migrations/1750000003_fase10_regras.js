// Migração Fase 10 — endurecimento das regras de API por perfil.
// Até aqui as coleções operacionais estavam permissivas (qualquer usuário
// autenticado lia/gravava tudo); o travava era só a interface (Fase 3). Agora o
// banco garante: leitura para autenticados (cliente externo enxerga apenas os
// registros do próprio vínculo), escrita apenas admin; chamados podem ser
// atualizados por técnicos (status/designação/timeline); cliente externo abre
// chamado só para o próprio cliente e NÃO altera o próprio perfil/vínculo.
// Idempotente: regras são reatribuídas por inteiro a cada execução e o campo
// `ativo` (gestão de usuários) só é adicionado quando não existe.
//
// Observação de design: /tv (Painel TV público) passa a exigir autenticação
// para ler dados — a regra de leitura é "autenticados", decisão da Fase 10.

migrate(
  (app) => {
    const ADMIN = '@request.auth.perfil = "admin"'
    const AUTENTICADO = '@request.auth.id != ""'
    const EQUIPE = '(@request.auth.perfil = "admin" || @request.auth.perfil = "tecnico")'
    // Cliente externo só enxerga registros do próprio vínculo (nome da empresa).
    const clienteProprio = (campo) =>
      `(@request.auth.perfil = "cliente" && ${campo} = @request.auth.vinculo)`

    /* 1. Campo `ativo` na coleção users (gestão de usuários da Fase 10). */
    const users = app.findCollectionByNameOrId('users')
    let temAtivo = false
    try {
      temAtivo = !!users.fields.getByName('ativo')
    } catch (e) {
      temAtivo = false
    }
    if (!temAtivo) {
      users.fields.add(new BoolField({ name: 'ativo' }))
      app.save(users)
      // Backfill único: quem já existia continua ativo.
      const existentes = app.findRecordsByFilter('users', '', '-created', 0, 0)
      for (const r of existentes) {
        if (!r.getBool('ativo')) {
          r.set('ativo', true)
          app.save(r)
        }
      }
    }

    /* 2. Regras por coleção. */

    // Leitura geral autenticada; cliente externo só enxerga o próprio vínculo
    // (os demais perfis leem tudo); escrita exclusiva do admin.
    const regrasLeitura = (colecao, campoVinculo) => {
      const c = app.findCollectionByNameOrId(colecao)
      const restricaoCliente = campoVinculo
        ? ` && (@request.auth.perfil != "cliente" || ${clienteProprio(campoVinculo)})`
        : ''
      const regra = `${AUTENTICADO}${restricaoCliente}`
      c.listRule = regra
      c.viewRule = regra
      c.createRule = ADMIN
      c.updateRule = ADMIN
      c.deleteRule = ADMIN
      app.save(c)
    }

    regrasLeitura('clientes', 'nome')
    regrasLeitura('equipamentos', null)
    regrasLeitura('locacoes', 'cliente')
    regrasLeitura('filiais', null)
    regrasLeitura('titulos', 'parte')
    regrasLeitura('tecnicos', null)

    // Chamados: leitura autenticada (cliente só os do vínculo); criação pela
    // equipe e pelo cliente (apenas para o próprio cliente, portal); update
    // pela equipe (status/designação/timeline); exclusão só admin.
    const chamados = app.findCollectionByNameOrId('chamados')
    const regraClienteChamado = clienteProprio('cliente')
    chamados.listRule = `${AUTENTICADO} && (${EQUIPE.slice(1, -1)} || ${regraClienteChamado.slice(1, -1)})`
    chamados.viewRule = chamados.listRule
    chamados.createRule = `${ADMIN} || @request.auth.perfil = "tecnico" || (${regraClienteChamado.slice(1, -1)} && @request.body.cliente = @request.auth.vinculo)`
    chamados.updateRule = EQUIPE
    chamados.deleteRule = ADMIN
    app.save(chamados)

    // Users: o admin gerencia usuários (tela /usuarios); o usuário comum vê a
    // si mesmo e não pode alterar o próprio perfil, vínculo, verified ou email.
    users.listRule = ADMIN
    users.viewRule = `${ADMIN} || id = @request.auth.id`
    users.createRule = ADMIN
    users.updateRule = `${ADMIN} || (id = @request.auth.id && @request.body.perfil:isset = false && @request.body.vinculo:isset = false && @request.body.verified:isset = false && @request.body.email:isset = false)`
    users.deleteRule = ADMIN
    // Manage rule: permite ao admin redefinir a senha/e-mail de outro usuário
    // sem informar a senha antiga (tela /usuarios → "Redefinir senha").
    users.manageRule = ADMIN
    app.save(users)
  },
  (app) => {
    // Rollback: volta ao estado anterior (permissivo) — as coleções operacionais
    // com regras vazias ("qualquer um") e users restrito ao próprio registro.
    const nomes = [
      'clientes',
      'equipamentos',
      'locacoes',
      'filiais',
      'titulos',
      'tecnicos',
      'chamados',
    ]
    for (const nome of nomes) {
      const c = app.findCollectionByNameOrId(nome)
      c.listRule = ''
      c.viewRule = ''
      c.createRule = ''
      c.updateRule = ''
      c.deleteRule = ''
      app.save(c)
    }
    const users = app.findCollectionByNameOrId('users')
    users.listRule = 'id = @request.auth.id'
    users.viewRule = 'id = @request.auth.id'
    users.createRule = ''
    users.updateRule = 'id = @request.auth.id'
    users.deleteRule = 'id = @request.auth.id'
    users.manageRule = ''
    app.save(users)
  },
)
