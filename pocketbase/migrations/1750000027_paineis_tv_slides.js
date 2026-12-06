// Painéis de TV: campo "slides" (carrossel estilo BI Bitrix24).
//
// Cada painel passa a poder guardar uma lista de slides, em que cada item tem:
//   { bloco, filiaisSelecionadas[], tempoSegundos, ordem, ativo }
// — bloco: um dos blocos válidos do painel (aditivo: os blocos antigos seguem);
// — filiaisSelecionadas: nomes de filiais marcadas para o bloco "filiais";
// — tempoSegundos: tempo de exibição individual do slide (default = global);
// — ordem: posição no carrossel; ativo: entra ou não na exibição.
//
// Painéis antigos sem "slides" continuam funcionando: o hook e a tela /tv
// derivam o carrossel de "blocos" + "intervaloSegundos" quando "slides" está
// vazio. O campo é JSON (maxSize 256 kB) e a coleção mantém TODAS as regras
// admin — a exibição pública segue apenas pela rota por token.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('paineis_tv')
    if (!col.fields.getByName('slides')) {
      col.fields.add(new JSONField({ name: 'slides', maxSize: 262144 }))
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('paineis_tv')
    if (col.fields.getByName('slides')) {
      col.fields.removeByName('slides')
      app.save(col)
    }
  },
)
