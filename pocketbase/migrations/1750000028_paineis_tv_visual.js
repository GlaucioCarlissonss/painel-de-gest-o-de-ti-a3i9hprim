// Painéis de TV: personalização visual por painel (cores + logo).
//
// Campos novos (aditivos, com defaults = identidade IARX atual da TV):
//   corPrimaria — cor de destaque (títulos, barra de progresso, acentos);
//   corFundo    — cor de fundo da TV;
//   logo        — arquivo de imagem (JPG/PNG/SVG, único, máx 2 MB) exibido no
//                 lugar do logo padrão IARX no header da TV.
// Idempotente: só adiciona o campo se ele ainda não existir. Painéis antigos
// sem valores gravados seguem com os defaults (o front resolve vazio → default).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('paineis_tv')
    let mudou = false
    if (!col.fields.getByName('corPrimaria')) {
      col.fields.add(
        new TextField({
          name: 'corPrimaria',
          required: false,
          max: 9,
          pattern: '^#[0-9a-fA-F]{6}$',
        }),
      )
      mudou = true
    }
    if (!col.fields.getByName('corFundo')) {
      col.fields.add(
        new TextField({ name: 'corFundo', required: false, max: 9, pattern: '^#[0-9a-fA-F]{6}$' }),
      )
      mudou = true
    }
    if (!col.fields.getByName('logo')) {
      col.fields.add(
        new FileField({
          name: 'logo',
          maxSelect: 1,
          maxSize: 2 * 1024 * 1024,
          mimeTypes: ['image/jpeg', 'image/png', 'image/svg+xml'],
        }),
      )
      mudou = true
    }
    if (mudou) app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('paineis_tv')
    try {
      col.fields.removeByName('corPrimaria')
    } catch (e) {}
    try {
      col.fields.removeByName('corFundo')
    } catch (e) {}
    try {
      col.fields.removeByName('logo')
    } catch (e) {}
    app.save(col)
  },
)
