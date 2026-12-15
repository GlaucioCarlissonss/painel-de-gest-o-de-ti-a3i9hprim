// Estado global vindo do banco Skip Cloud (PocketBase): as coleções são a fonte
// de verdade. No mount buscamos tudo via src/services/pbData.ts e assinamos
// realtime para reagir a mudanças. Cada ação do usuário (abrir chamado, mover
// kanban, atribuir técnico, cadastrar/renovar locação) grava via API — a tela
// atualiza pelo realtime, com atualização otimista quando é imediata.
// Carga resiliente: cada coleção falha sozinha (Promise.allSettled) e o erro
// fica por fonte, com recarregar() exposto para o banner do Layout.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from 'react'
import pb from '@/lib/pocketbase/client'
import { toast } from 'sonner'
import {
  Chamado,
  EventoTimeline,
  Locacao,
  StatusChamado,
  Tecnico,
  TipoChamado,
  Cliente,
} from '@/data/mockData'
import {
  EntradaChamado,
  classificarChamado,
  designarAutomatico,
  formatarDataBR,
  proximoNumeroChamado,
} from '@/lib/regras'
import { hoje } from '@/lib/hoje'
import {
  fetchChamados,
  fetchClientes,
  fetchLocacoes,
  fetchTecnicos,
  mapChamado,
  mapLocacao,
} from '@/services/pbData'
import { anexarAoForm } from '@/services/anexos'
import { useRealtime } from '@/hooks/use-realtime'
import { persistirChamado, statusPorVencimento, toRecord } from '@/state/appDataHelpers'
import { useAutorLogado } from '@/state/usePapelAtual'
import { limparSessaoExpirada } from '@/state/errosGravacao'

export interface NovaLocacao {
  cliente: string
  equipamento: string
  tipoEquipamento: Locacao['tipoEquipamento']
  dataInicio: string // dd/mm/aaaa
  dataFim: string // dd/mm/aaaa
  valorMensal: number
}

export type FonteDados = 'chamados' | 'locacoes' | 'clientes' | 'tecnicos'

export type ErrosPorFonte = Record<FonteDados, string | null>

const FONTE_VAZIA: ErrosPorFonte = {
  chamados: null,
  locacoes: null,
  clientes: null,
  tecnicos: null,
}

interface AppDataContexto {
  agora: Date
  carregando: boolean
  seloFonte: 'Dados do banco'
  erro: string | null
  errosPorFonte: ErrosPorFonte
  recarregar: () => void
  contratosModelo: ContratoModelo[]
  chamados: Chamado[]
  locacoes: Locacao[]
  clientes: Cliente[]
  tecnicos: Tecnico[]
  abrirChamado: (entrada: EntradaChamado, viaPortal?: boolean, anexos?: File[]) => Chamado
  moverChamado: (id: string, novoStatus: StatusChamado) => void
  atribuirTecnico: (id: string, tecnicoNome: string) => void
  escalonarChamado: (id: string) => void
  cadastrarLocacao: (dados: NovaLocacao, anexos?: File[]) => Promise<Locacao>
  editarLocacao: (id: string, dados: Partial<NovaLocacao>, anexos?: File[]) => Promise<void>
  renovarLocacao: (id: string, novaDataFim: string) => void
  encerrarLocacao: (id: string) => void
}

/** Contrato pronto (coleção contratos_modelo) para pré-preencher locações. */
export interface ContratoModelo {
  id: string
  nome: string
  cliente: string
  tipoEquipamento: string
  periodoMeses: number
  valorMensal: number
  clausulas: string
}

const Ctx = createContext<AppDataContexto | null>(null)

function mensagemDe(e: unknown, fonte: string): string {
  return `Falha ao carregar ${fonte}. Verifique a conexão.`
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [chamados, setChamados] = useState<Chamado[]>([])
  const [locacoes, setLocacoes] = useState<Locacao[]>([])
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([])
  const [contratosModelo, setContratosModelo] = useState<ContratoModelo[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [errosPorFonte, setErrosPorFonte] = useState<ErrosPorFonte>(FONTE_VAZIA)
  const agora = useMemo(() => hoje(), [])
  const autorLogado = useAutorLogado()

  const proximoId = useRef(100)

  const novoId = useCallback((prefixo: string) => {
    proximoId.current += 1
    return `${prefixo}-n${proximoId.current}`
  }, [])

  /* ------------------------------ carga inicial ------------------------------ */
  // Resiliente: cada fonte falha sozinha (allSettled); o app nunca fica
  // inteiro vazio por causa de uma coleção só.
  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    setErrosPorFonte(FONTE_VAZIA)
    const resultados = await Promise.allSettled([
      fetchChamados(),
      fetchLocacoes(),
      fetchClientes(),
      fetchTecnicos(),
      pb.collection('contratos_modelo').getFullList({ sort: 'nome', requestKey: null }),
    ])
    const [chs, locs, cls, tecs, ctrs] = resultados

    if (chs.status === 'fulfilled') setChamados(chs.value)
    if (locs.status === 'fulfilled') setLocacoes(locs.value)
    if (cls.status === 'fulfilled') setClientes(cls.value)
    if (tecs.status === 'fulfilled') setTecnicos(tecs.value)
    if (ctrs.status === 'fulfilled') {
      setContratosModelo(
        (ctrs.value as unknown as Record<string, unknown>[]).map(mapContratoModelo),
      )
    }

    const falhas: Partial<ErrosPorFonte> = {}
    const nomes: FonteDados[] = ['chamados', 'locacoes', 'clientes', 'tecnicos']
    ;[chs, locs, cls, tecs].forEach((r, i) => {
      if (r.status === 'rejected') {
        falhas[nomes[i]] = mensagemDe(r.reason, nomes[i])
        console.error(`Falha ao carregar ${nomes[i]}:`, r.reason)
      }
    })
    if (ctrs.status === 'rejected') {
      console.error('Falha ao carregar contratos_modelo:', ctrs.reason)
    }
    const teveFalha = Object.values(falhas).some(Boolean)
    if (teveFalha) {
      setErrosPorFonte({ ...FONTE_VAZIA, ...falhas })
      setErro('Algumas fontes não carregaram. As demais seguem disponíveis.')
    }
    setCarregando(false)
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const recarregar = useCallback(() => {
    void carregar()
  }, [carregar])

  /* -------------------------------- realtime --------------------------------- */
  useRealtime('chamados', ({ record, action }) => {
    const mapped = mapChamado(record as unknown as Record<string, unknown>)
    setChamados((prev) => {
      if (action === 'delete') return prev.filter((c) => c.id !== mapped.id)
      const idx = prev.findIndex((c) => c.id === mapped.id)
      if (idx === -1) return [mapped, ...prev]
      const next = [...prev]
      next[idx] = mapped
      return next
    })
  })
  useRealtime('locacoes', ({ record, action }) => {
    const mapped = mapLocacao(record as unknown as Record<string, unknown>)
    setLocacoes((prev) => {
      if (action === 'delete') return prev.filter((l) => l.id !== mapped.id)
      const idx = prev.findIndex((l) => l.id === mapped.id)
      if (idx === -1) return [mapped, ...prev]
      const next = [...prev]
      next[idx] = mapped
      return next
    })
  })

  /* ------------------------------- chamados ---------------------------------- */

  const abrirChamado = useCallback(
    (entrada: EntradaChamado, viaPortal = false, anexos: File[] = []): Chamado => {
      const resultado = classificarChamado(entrada, {
        clientes,
        locacoes,
        chamadosExistentes: chamados,
        agora,
      })
      const aberturaISO = formatarISO(agora)
      const prazoISO = formatarISO(new Date(agora.getTime() + resultado.slaHoras * 3600_000))
      const numero = proximoNumeroChamado(chamados)

      // Designação automática (projeto → manual, fica sem técnico)
      const designado = designarAutomatico(entrada.tipo, tecnicos, chamados)
      const eventos: EventoTimeline[] = [
        {
          id: novoId('ev'),
          dataHora: aberturaISO,
          autor: viaPortal ? entrada.clienteNome : autorLogado,
          descricao: viaPortal
            ? `Chamado aberto via Portal do Cliente (${entrada.tipo})`
            : `Chamado aberto pelo gestor (${entrada.tipo})`,
          tipo: 'abertura',
        },
        ...resultado.motivos.map((m) => ({
          id: novoId('ev'),
          dataHora: aberturaISO,
          autor: 'Sistema (classificação automática)',
          descricao: m,
          tipo: 'atualizacao' as const,
        })),
      ]
      if (designado) {
        eventos.push({
          id: novoId('ev'),
          dataHora: aberturaISO,
          autor: 'Sistema (fila inteligente)',
          descricao: `Designado a ${designado.nome} (${designado.nivel}, menor carga).`,
          tipo: 'designacao',
        })
      } else {
        eventos.push({
          id: novoId('ev'),
          dataHora: aberturaISO,
          autor: 'Sistema (fila inteligente)',
          descricao: 'Projeto: designação manual pelo gestor.',
          tipo: 'atualizacao',
        })
      }
      if (resultado.escalonar) {
        eventos.push({
          id: novoId('ev'),
          dataHora: aberturaISO,
          autor: 'Sistema (classificação automática)',
          descricao: `Escalonamento automático aplicado (${resultado.motivos[resultado.motivos.length - 1]})`,
          tipo: 'escalonamento',
        })
      }

      const local: Chamado = {
        id: `temp-${novoId('ch')}`,
        numero,
        cliente: entrada.clienteNome,
        clienteId: entrada.clienteId,
        equipamento: entrada.equipamento,
        tipo: entrada.tipo,
        prioridade: resultado.escalonar ? 'Alta' : resultado.prioridade,
        status: resultado.escalonar ? 'Escalonado' : 'Aberto',
        aberturaISO,
        slaHoras: resultado.slaHoras,
        prazoISO,
        descricao: entrada.descricao,
        tecnico: designado?.nome,
        timeline: eventos,
        abertoViaPortal: viaPortal,
      }

      // Otimista: aparece já na Central e na fila; o realtime troca o id.
      setChamados((prev) => [local, ...prev])

      const gravar = async () => {
        let rec: Record<string, unknown>
        if (anexos.length > 0) {
          // Upload real de arquivos: FormData com o anexo(s) + campos do chamado.
          const form = new FormData()
          form.append('numero', numero)
          form.append('cliente', local.cliente)
          form.append('clienteId', local.clienteId ?? '')
          form.append('equipamento', local.equipamento ?? '')
          form.append('tipo', local.tipo)
          form.append('prioridade', local.prioridade)
          form.append('status', local.status)
          form.append('aberturaISO', aberturaISO)
          form.append('slaHoras', String(local.slaHoras))
          form.append('prazoISO', prazoISO)
          form.append('descricao', local.descricao ?? '')
          form.append('tecnico', local.tecnico ?? '')
          form.append('abertoViaPortal', String(viaPortal))
          form.append('timeline', JSON.stringify(eventos))
          anexarAoForm(form, anexos)
          const criado = await pb.collection('chamados').create(form)
          rec = criado as unknown as Record<string, unknown>
        } else {
          const criado = await pb.collection('chamados').create({
            numero,
            cliente: local.cliente,
            clienteId: local.clienteId ?? '',
            equipamento: local.equipamento ?? '',
            tipo: local.tipo,
            prioridade: local.prioridade,
            status: local.status,
            aberturaISO,
            slaHoras: local.slaHoras,
            prazoISO,
            descricao: local.descricao ?? '',
            tecnico: local.tecnico ?? '',
            abertoViaPortal: viaPortal,
            timeline: JSON.stringify(eventos),
          })
          rec = criado as unknown as Record<string, unknown>
        }
        const gravado = mapChamado(rec)
        setChamados((prev) => prev.map((c) => (c.id === local.id ? gravado : c)))
      }
      gravar()
        .then(() => {
          // Sucesso só APÓS confirmação real do banco.
          toast.success(`Chamado ${numero} aberto.`, {
            description: anexos.length > 0 ? `${anexos.length} anexo(s) enviado(s).` : undefined,
          })
        })
        .catch((e) => {
          console.error('Falha ao gravar chamado no banco:', e)
          setChamados((prev) => prev.filter((c) => c.id !== local.id))
          setErro('Não foi possível gravar o chamado no banco.')
          // 401 → sessão limpa; o AuthContext avisa "Sessão expirada".
          if (limparSessaoExpirada(e)) return
          toast.error('Não foi possível gravar o chamado no banco.', {
            description: 'Verifique a conexão e tente abrir novamente.',
          })
        })

      return local
    },
    [chamados, locacoes, clientes, tecnicos, agora, novoId, autorLogado],
  )

  const moverChamado = useCallback(
    (id: string, novoStatus: StatusChamado) => {
      const alvo = chamados.find((c) => c.id === id)
      if (!alvo || alvo.status === novoStatus) return
      const tipoEvento: EventoTimeline['tipo'] =
        novoStatus === 'Resolvido'
          ? 'resolucao'
          : novoStatus === 'Fechado'
            ? 'fechamento'
            : novoStatus === 'Escalonado'
              ? 'escalonamento'
              : 'atualizacao'
      const descricoes: Record<StatusChamado, string> = {
        Aberto: 'Reaberto',
        'Em Atendimento': 'Movido para Em Atendimento',
        Escalonado: 'Escalonado para o nível 2',
        Resolvido: 'Resolvido pelo técnico',
        Fechado: 'Chamado fechado após validação',
      }
      const evento: EventoTimeline = {
        id: novoId('ev'),
        dataHora: formatarISO(agora),
        autor: autorLogado,
        descricao: descricoes[novoStatus],
        tipo: tipoEvento,
      }
      const atualizado: Chamado = {
        ...alvo,
        status: novoStatus,
        timeline: [...alvo.timeline, evento],
      }
      setChamados((prev) => prev.map((c) => (c.id === id ? atualizado : c)))
      persistirChamado(atualizado, setChamados, setErro)
    },
    [chamados, agora, novoId, autorLogado],
  )

  const atribuirTecnico = useCallback(
    (id: string, tecnicoNome: string) => {
      const alvo = chamados.find((c) => c.id === id)
      if (!alvo || alvo.tecnico === tecnicoNome) return
      const evento: EventoTimeline = {
        id: novoId('ev'),
        dataHora: formatarISO(agora),
        autor: autorLogado,
        descricao: `Designado manualmente a ${tecnicoNome}.`,
        tipo: 'designacao',
      }
      const atualizado: Chamado = {
        ...alvo,
        tecnico: tecnicoNome,
        timeline: [...alvo.timeline, evento],
      }
      setChamados((prev) => prev.map((c) => (c.id === id ? atualizado : c)))
      persistirChamado(atualizado, setChamados, setErro)
    },
    [chamados, agora, novoId, autorLogado],
  )

  const escalonarChamado = useCallback(
    (id: string) => {
      const alvo = chamados.find((c) => c.id === id)
      if (!alvo) return
      const nivelAtual = alvo.tipo === 'Suporte N1' ? 'N1' : 'N2'
      const destino = (alvo.tipo === 'Suporte N1' ? 'Suporte N2' : alvo.tipo) as TipoChamado
      const evento: EventoTimeline = {
        id: novoId('ev'),
        dataHora: formatarISO(agora),
        autor: autorLogado,
        descricao: `Escalonado do ${nivelAtual} para ${destino}.`,
        tipo: 'escalonamento',
      }
      const atualizado: Chamado = {
        ...alvo,
        status: 'Escalonado',
        tipo: destino,
        timeline: [...alvo.timeline, evento],
      }
      setChamados((prev) => prev.map((c) => (c.id === id ? atualizado : c)))
      persistirChamado(atualizado, setChamados, setErro)
    },
    [chamados, agora, novoId, autorLogado],
  )

  /* -------------------------------- locações --------------------------------- */

  const cadastrarLocacao = useCallback(
    (dados: NovaLocacao, anexos: File[] = []): Promise<Locacao> => {
      const idLocal = `temp-${novoId('loc')}`
      const local: Locacao = {
        id: idLocal,
        ...dados,
        status: statusPorVencimento({ ...dados, id: idLocal, status: 'Ativo' }),
      }
      setLocacoes((prev) => [local, ...prev])

      // Gravação REAL no banco; sucesso só depois da confirmação do PocketBase
      // (o toast de sucesso nunca antecipa a resposta).
      const gravar = async (): Promise<Locacao> => {
        let rec: Record<string, unknown>
        if (anexos.length > 0) {
          const form = new FormData()
          for (const [campo, valor] of Object.entries(toRecord(dados))) {
            form.append(campo, String(valor))
          }
          anexarAoForm(form, anexos)
          const criado = await pb.collection('locacoes').create(form)
          rec = criado as unknown as Record<string, unknown>
        } else {
          const criado = await pb.collection('locacoes').create(toRecord(dados))
          rec = criado as unknown as Record<string, unknown>
        }
        const gravada = mapLocacao(rec)
        setLocacoes((prev) => prev.map((l) => (l.id === local.id ? gravada : l)))
        return gravada
      }

      return gravar()
        .then((gravada) => {
          toast.success('Locação cadastrada.', {
            description: `${dados.cliente} · ${dados.equipamento}`,
          })
          return gravada
        })
        .catch((e) => {
          console.error('Falha ao gravar locação no banco:', e)
          // Remove a linha otimista — o banco NÃO tem o registro.
          setLocacoes((prev) => prev.filter((l) => l.id !== local.id))
          setErro('Não foi possível gravar a locação no banco.')
          // 401 → sessão limpa; o AuthContext avisa "Sessão expirada".
          if (limparSessaoExpirada(e)) throw e
          toast.error('Não foi possível gravar a locação no banco.', {
            description: 'Verifique a conexão e tente cadastrar novamente.',
          })
          throw e
        })
    },
    [novoId],
  )

  const editarLocacao = useCallback(
    (id: string, dados: Partial<NovaLocacao>, anexos: File[] = []): Promise<void> => {
      setLocacoes((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l
          const atualizado = { ...l, ...dados }
          return { ...atualizado, status: statusPorVencimento(atualizado) }
        }),
      )
      // Anexos vão via FormData (campo file `anexos`); sem anexos, JSON puro.
      const enviar = async () => {
        if (anexos.length === 0) {
          return pb.collection('locacoes').update(id, toRecord(dados))
        }
        const form = new FormData()
        for (const [campo, valor] of Object.entries(toRecord(dados))) {
          form.append(campo, String(valor))
        }
        anexarAoForm(form, anexos)
        return pb.collection('locacoes').update(id, form)
      }
      return enviar()
        .then((rec) => {
          // Estado local passa a refletir o que o banco confirmou (inclui anexos).
          const gravada = mapLocacao(rec as unknown as Record<string, unknown>)
          setLocacoes((prev) => prev.map((l) => (l.id === id ? { ...l, ...gravada } : l)))
          toast.success('Locação atualizada.')
        })
        .catch((e) => {
          console.error('Falha ao editar locação no banco:', e)
          setErro('Não foi possível atualizar a locação no banco.')
          if (limparSessaoExpirada(e)) return
          toast.error('Não foi possível atualizar a locação no banco.', {
            description: 'A lista foi revertida? Tente salvar novamente.',
          })
          throw e
        })
    },
    [],
  )

  const renovarLocacao = useCallback(
    (id: string, novaDataFim: string) => {
      setLocacoes((prev) =>
        prev.map((l) => {
          if (l.id !== id) return l
          const renovada: Locacao = {
            ...l,
            dataInicio: formatarDataBR(agora),
            dataFim: novaDataFim,
            status: 'Ativo',
          }
          return { ...renovada, status: statusPorVencimento(renovada) }
        }),
      )
      pb.collection('locacoes')
        .update(id, { dataInicio: formatarDataBR(agora), dataFim: novaDataFim, status: 'Ativo' })
        .then(() => {
          toast.success('Locação renovada.', { description: `Novo fim: ${novaDataFim}` })
        })
        .catch((e) => {
          console.error('Falha ao renovar locação no banco:', e)
          setErro('Não foi possível renovar a locação no banco.')
          if (limparSessaoExpirada(e)) return
          toast.error('Não foi possível renovar a locação no banco.')
        })
    },
    [agora],
  )

  const encerrarLocacao = useCallback((id: string) => {
    setLocacoes((prev) =>
      prev.map((l) => (l.id === id ? { ...l, status: 'Encerrado' as const } : l)),
    )
    pb.collection('locacoes')
      .update(id, { status: 'Encerrado' })
      .then(() => {
        toast.success('Locação encerrada. Movida para o histórico.')
      })
      .catch((e) => {
        console.error('Falha ao encerrar locação no banco:', e)
        setErro('Não foi possível encerrar a locação no banco.')
        if (limparSessaoExpirada(e)) return
        toast.error('Não foi possível encerrar a locação no banco.')
      })
  }, [])

  const value = useMemo<AppDataContexto>(
    () => ({
      agora,
      carregando,
      seloFonte: 'Dados do banco' as const,
      erro,
      errosPorFonte,
      recarregar,
      contratosModelo,
      chamados,
      locacoes,
      clientes,
      tecnicos,
      abrirChamado,
      moverChamado,
      atribuirTecnico,
      escalonarChamado,
      cadastrarLocacao,
      editarLocacao,
      renovarLocacao,
      encerrarLocacao,
    }),
    [
      agora,
      carregando,
      erro,
      errosPorFonte,
      recarregar,
      contratosModelo,
      chamados,
      locacoes,
      clientes,
      tecnicos,
      abrirChamado,
      moverChamado,
      atribuirTecnico,
      escalonarChamado,
      cadastrarLocacao,
      editarLocacao,
      renovarLocacao,
      encerrarLocacao,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAppData(): AppDataContexto {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAppData deve ser usado dentro de AppDataProvider')
  return ctx
}

/** Normaliza um registro de contratos_modelo. */
function mapContratoModelo(rec: Record<string, unknown>): ContratoModelo {
  return {
    id: String(rec.id ?? ''),
    nome: String(rec.nome ?? ''),
    cliente: String(rec.cliente ?? ''),
    tipoEquipamento: String(rec.tipoEquipamento ?? ''),
    periodoMeses: Number(rec.periodoMeses ?? 12),
    valorMensal: Number(rec.valorMensal ?? 0),
    clausulas: String(rec.clausulas ?? ''),
  }
}

function formatarISO(data: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}T${p(data.getHours())}:${p(data.getMinutes())}:00`
}
