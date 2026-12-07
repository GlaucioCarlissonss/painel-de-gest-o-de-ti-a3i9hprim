// Desconectar WhatsApp — pedido do dono (07/12/2026): "a ferramenta Meu Bolso
// não tem um local de conectar e desconectar WhatsApp".
//
// Aqui ficam as duas ações que faltavam no Painel de Gestão de TI:
//   POST /backend/v1/whatsapp/desconectar/{instancia}
//   GET  /backend/v1/whatsapp/estado/{instancia}
//
// A rota de conectar e a lista de instâncias já existem em whatsapp_api.pb.js.
// Não usar /desconectar sem o nome na mesma posição de /conectar: o PocketBase
// recusa padrões que colidem e o backend não sobe.
//
// DESCONECTAR é destrutivo do ponto de vista do negócio: a sessão do WhatsApp
// cai e o número precisa ler QR de novo. A tela pede confirmação com ciência.
routerAdd('POST', '/backend/v1/whatsapp/desconectar/{instancia}', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  if (!urlBase || !chave) {
    return e.json(400, { ok: false, erro: 'Evolution API não configurada.' })
  }
  const instancia = (e.request.pathParam('instancia') || '').toString()
  if (!instancia) return e.json(400, { ok: false, erro: 'Informe a instância.' })

  // Só quem opera o painel desconecta: é ação irreversível sem o celular.
  let autorizado = false
  try {
    autorizado = !!e.auth
  } catch (errAuth) {
    autorizado = false
  }
  if (!autorizado) {
    return e.json(401, { ok: false, erro: 'Sessão necessária para desconectar.' })
  }

  try {
    const r = $http.send({
      url: urlBase + '/instance/logout/' + encodeURIComponent(instancia),
      method: 'DELETE',
      headers: { apikey: chave },
      timeout: 20,
    })
    return e.json(200, {
      ok: r.statusCode < 300,
      instancia: instancia,
      status: r.statusCode,
      detalhe:
        r.statusCode < 300
          ? 'Sessão encerrada. Para voltar a usar, conecte de novo pelo QR Code.'
          : 'A Evolution recusou: ' + JSON.stringify(r.json || {}),
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: 'Falha ao desconectar: ' + String(err) })
  }
})

// Estado de UMA instância, para a tela pintar o badge certo sem depender da lista.
routerAdd('GET', '/backend/v1/whatsapp/estado/{instancia}', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  const instancia = (e.request.pathParam('instancia') || '').toString()
  if (!urlBase || !chave) {
    return e.json(200, { ok: false, configurado: false, estado: 'disconnected' })
  }
  try {
    const r = $http.send({
      url: urlBase + '/instance/connectionState/' + encodeURIComponent(instancia),
      method: 'GET',
      headers: { apikey: chave },
      timeout: 15,
    })
    const inst = (r.json && r.json.instance) || {}
    const bruto = (inst.state || 'close').toString()
    return e.json(200, {
      ok: true,
      configurado: true,
      instancia: instancia,
      estado:
        bruto === 'open' ? 'connected' : bruto === 'connecting' ? 'connecting' : 'disconnected',
      detalhe: bruto,
    })
  } catch (err) {
    return e.json(200, { ok: false, estado: 'disconnected', erro: String(err) })
  }
})
