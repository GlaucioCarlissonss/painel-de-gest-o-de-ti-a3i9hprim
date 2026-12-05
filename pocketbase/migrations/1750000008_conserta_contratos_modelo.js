// Conserto da coleção `contratos_modelo`: a migração 1750000007 encontrou a
// coleção já existente (vazia, sem campos e sem regras — as listagens
// retornavam 403 "Only superusers" e sort=nome dava 400) e nada corrigiu.
// Aqui a coleção é REFEITA do zero: a antiga é apagada com todos os registros
// órfãos (sem campos não há dados a preservar) e uma nova é criada com os
// campos, regras e o seed idempotente de 4 modelos.
migrate(
  (app) => {
    const ADMIN = '@request.auth.perfil = "admin"'
    const AUTENTICADO = '@request.auth.id != ""'

    /* 1. Recria a coleção do zero, agora com campos e regras. */
    try {
      const antiga = app.findCollectionByNameOrId('contratos_modelo')
      app.delete(antiga)
    } catch (e) {
      // coleção ausente: nada a apagar
    }
    const c = new Collection({
      name: 'contratos_modelo',
      type: 'base',
      fields: [
        new TextField({ name: 'nome', max: 120 }),
        new TextField({ name: 'cliente', max: 120 }),
        new TextField({ name: 'tipoEquipamento', max: 60 }),
        new NumberField({ name: 'periodoMeses', onlyInt: true, min: 1 }),
        new NumberField({ name: 'valorMensal' }),
        new TextField({ name: 'clausulas', max: 2000 }),
        new AutodateField({ name: 'created', onCreate: true }),
        new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
      ],
      listRule: AUTENTICADO,
      viewRule: AUTENTICADO,
      createRule: ADMIN,
      updateRule: ADMIN,
      deleteRule: ADMIN,
    })
    app.save(c)

    /* 2. Seed idempotente dos contratos prontos. */
    const modelos = [
      {
        nome: 'Contrato padrão de impressora 12 meses',
        cliente: '',
        tipoEquipamento: 'Impressora Laser',
        periodoMeses: 12,
        valorMensal: 349.9,
        clausulas:
          'Locação de impressora laser com 5.000 impressões/mês inclusas; excedente cobrado por milheiro. Suporte corretivo em até 8h úteis. Toner, peças e manutenção inclusos; papel e grampeamento por conta do cliente. Fidelidade de 12 meses com multa rescisória de 20% do saldo.',
      },
      {
        nome: 'Notebook corporativo 24 meses',
        cliente: '',
        tipoEquipamento: 'Notebook',
        periodoMeses: 24,
        valorMensal: 289.0,
        clausulas:
          'Notebook corporativo (i5/16GB/512GB SSD) com Windows Pro e suíte de produtividade. Troca de equipamento defeituoso em até 24h úteis. Backup do usuário por conta do cliente. Fidelidade de 24 meses; renovação automática por iguais períodos salvo aviso de 30 dias.',
      },
      {
        nome: 'Desktop administrativo 18 meses',
        cliente: '',
        tipoEquipamento: 'Computador Desktop',
        periodoMeses: 18,
        valorMensal: 199.9,
        clausulas:
          'Desktop administrativo (i5/8GB/256GB SSD) com monitor 21". Suporte N1 remoto ilimitado e visita técnica em até 1 dia útil. Garantia estendida inclusa. Fidelidade de 18 meses com opção de compra ao final por valor residual acordado.',
      },
      {
        nome: 'Tablet para equipe de vendas 12 meses',
        cliente: '',
        tipoEquipamento: 'Tablet / Mobile',
        periodoMeses: 12,
        valorMensal: 159.9,
        clausulas:
          'Tablet 10" Wi-Fi com capa protetora e MDM (gerenciamento de dispositivos). Configuração inicial e imagens corporativas inclusas. Quebra acidental coberta até 2 sinistros por período. Fidelidade de 12 meses.',
      },
    ]
    for (const m of modelos) {
      let existe = false
      try {
        existe = !!app.findFirstRecordByFilter('contratos_modelo', 'nome = {:nome}', {
          nome: m.nome,
        })
      } catch (e) {
        existe = false
      }
      if (existe) continue
      const rec = new Record(c)
      rec.set('nome', m.nome)
      rec.set('cliente', m.cliente)
      rec.set('tipoEquipamento', m.tipoEquipamento)
      rec.set('periodoMeses', m.periodoMeses)
      rec.set('valorMensal', m.valorMensal)
      rec.set('clausulas', m.clausulas)
      app.save(rec)
    }
  },
  (app) => {
    // Rollback: apenas desliga as regras de escrita (estrutura permanece).
    try {
      const c = app.findCollectionByNameOrId('contratos_modelo')
      c.createRule = null
      c.updateRule = null
      c.deleteRule = null
      app.save(c)
    } catch (e) {
      // coleção ausente: nada a fazer
    }
  },
)
