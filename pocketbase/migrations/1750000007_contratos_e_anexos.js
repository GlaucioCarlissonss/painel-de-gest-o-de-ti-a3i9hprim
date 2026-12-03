// Migração QA + funcionalidades: 1) coleção `contratos_modelo` (contratos
// prontos para pré-preencher locações) com seed idempotente de 4 modelos
// realistas; 2) campo de arquivo múltiplo `anexos` (jpg/png/pdf) nas coleções
// `locacoes` e `chamados` — upload real via file upload do PocketBase.
// Idempotente: coleção só é criada se não existir; campos só são adicionados
// quando ausentes; seed só insere modelos cujo nome ainda não existe.
migrate(
  (app) => {
    const ADMIN = '@request.auth.perfil = "admin"'
    const AUTENTICADO = '@request.auth.id != ""'

    /* 1. Coleção contratos_modelo. */
    let contratos
    try {
      contratos = app.findCollectionByNameOrId('contratos_modelo')
    } catch (e) {
      contratos = new Collection({
        name: 'contratos_modelo',
        type: 'base',
        fields: [
          new TextField({ name: 'nome', required: true, max: 120 }),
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
      app.save(contratos)
    }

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
        const achado = app.findFirstRecordByFilter('contratos_modelo', 'nome = {:nome}', {
          nome: m.nome,
        })
        existe = !!achado
      } catch (e) {
        existe = false
      }
      if (existe) continue
      const rec = new Record(contratos)
      rec.set('nome', m.nome)
      rec.set('cliente', m.cliente)
      rec.set('tipoEquipamento', m.tipoEquipamento)
      rec.set('periodoMeses', m.periodoMeses)
      rec.set('valorMensal', m.valorMensal)
      rec.set('clausulas', m.clausulas)
      app.save(rec)
    }

    /* 3. Campo de anexos (múltiplos: jpg, png, pdf) em locacoes e chamados. */
    const temAnexos = (colecao) => {
      try {
        return !!colecao.fields.getByName('anexos')
      } catch (e) {
        return false
      }
    }
    for (const nome of ['locacoes', 'chamados']) {
      const c = app.findCollectionByNameOrId(nome)
      if (temAnexos(c)) continue
      c.fields.add(
        new FileField({
          name: 'anexos',
          maxSelect: 10,
          maxSize: 20_971_520,
          mimeTypes: ['image/jpeg', 'image/png', 'application/pdf'],
        }),
      )
      app.save(c)
    }
  },
  (app) => {
    // Rollback: remove o campo anexos e a coleção contratos_modelo (o seed vai junto).
    for (const nome of ['locacoes', 'chamados']) {
      const c = app.findCollectionByNameOrId(nome)
      try {
        c.fields.removeByName('anexos')
        app.save(c)
      } catch (e) {
        // campo ausente: nada a fazer
      }
    }
    try {
      const c = app.findCollectionByNameOrId('contratos_modelo')
      app.delete(c)
    } catch (e) {
      // coleção ausente: nada a fazer
    }
  },
)
