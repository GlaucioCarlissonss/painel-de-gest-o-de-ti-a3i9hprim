// Migração Fase 3 — login unificado: campo de perfil na coleção auth `users`
// (nativa do PocketBase) + seed idempotente dos 3 usuários de demonstração.
// O perfil é derivado da coleção de operação do usuário: admins são técnicos
// com nivel "Gestor" (perfil admin na coleção tecnicos), técnicos são os
// registros de tecnicos (N1/N2) e clientes são contatos de clientes.
// Idempotente: campo só é adicionado se não existir; usuário só é criado se o
// e-mail ainda não existir (findAuthRecordByEmail lança quando não acha).

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')

    /* 1. Campos de sessão (perfil, cargo e vínculo com técnicos/clientes). */
    let temPerfil = false
    try {
      temPerfil = !!users.fields.getByName('perfil')
    } catch (e) {
      temPerfil = false
    }
    if (!temPerfil) {
      users.fields.add(
        new SelectField({
          name: 'perfil',
          maxSelect: 1,
          values: ['admin', 'tecnico', 'cliente'],
        }),
      )
      users.fields.add(new TextField({ name: 'cargo' }))
      users.fields.add(new TextField({ name: 'vinculo' }))
      app.save(users)
    }

    /* 2. Seed idempotente dos usuários de demonstração (senha demo: itloc123).
     *    vinculo = nome do técnico (perfis admin/tecnico) ou do cliente
     *    (perfil cliente) nas coleções tecnicos/clientes — o app usa o nome. */
    const demo = [
      {
        email: 'admin@itloc.com.br',
        nome: 'Rafael Mendes',
        cargo: 'Admin / Gestor',
        perfil: 'admin',
        vinculo: 'Rafael Mendes',
      },
      {
        email: 'tecnico@itloc.com.br',
        nome: 'Bruna Teixeira',
        cargo: 'Técnica N1',
        perfil: 'tecnico',
        vinculo: 'Bruna Teixeira',
      },
      {
        email: 'cliente@itloc.com.br',
        nome: 'Dra. Helena Braga',
        cargo: 'Contato de TI · Clínica VitalCare',
        perfil: 'cliente',
        vinculo: 'Clínica VitalCare',
      },
    ]
    for (const d of demo) {
      try {
        app.findAuthRecordByEmail('users', d.email)
        continue // já existe: seed é no-op
      } catch (e) {
        // não existe ainda: cria abaixo
      }
      const rec = new Record(users)
      rec.set('email', d.email)
      rec.set('password', 'itloc123')
      rec.set('name', d.nome)
      rec.set('verified', true)
      rec.set('perfil', d.perfil)
      rec.set('cargo', d.cargo)
      rec.set('vinculo', d.vinculo)
      app.save(rec)
    }
  },
  (app) => {
    // Rollback: remove apenas o seed; os campos de perfil ficam (inofensivos).
    const emails = ['admin@itloc.com.br', 'tecnico@itloc.com.br', 'cliente@itloc.com.br']
    for (const email of emails) {
      try {
        app.delete(app.findAuthRecordByEmail('users', email))
      } catch (e) {
        // usuário ausente: nada a fazer
      }
    }
  },
)
