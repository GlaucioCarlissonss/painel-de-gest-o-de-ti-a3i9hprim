// Estado global vindo do banco Skip Cloud (PocketBase): as coleções são a fonte
// de verdade. No mount buscamos tudo via src/services/pbData.ts e assinamos
// realtime para reagir a mudanças. Cada ação do usuário (abrir chamado, mover
// kanban, atribuir técnico, cadastrar/renovar locação) grava via API — a tela
// atualiza pelo realtime, com atualização otimista quando é imediata.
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
import {
  Chamado,
  EventoTimeline,
  HOJE_MOCK,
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
import {
  fetchChamados,
  fetchClientes,
  fetchLocacoes,
  fetchTecnicos,
  mapChamado,
  mapLocacao,
} from '@/services/pbData'
import { useRealtime } from '@/hooks/use-realtime'
import { persistirChamado, statusPorVencimento, toRecord } from '@/state/appDataHelpers'
import { usePapelAtual, useAutorLogado } from '@/state/usePapelAtual'

export interface NovaLocacao {
  cliente: string
  equipamento: string
  tipoEquipamento: Locacao['tipoEquipamento']
  dataInicio: string // dd/mm/aaaa
  dataFim: string // dd/mm/aaaa
  valorMensal: number
}

interface AppDataContexto {
  agora: Date
  carregando: boolean
  seloFonte: 'Dados do banco'
  erro: string | null
  chamados: Chamado[]
  locacoes: Locacao[]
  clientes: Cliente[]
  tecnicos: Tecnico[]
  abrirChamado: (entrada: EntradaChamado, viaPortal?: boolean) => Chamado
  moverChamado: (id: string, novoStatus: StatusChamado) => void
  atribuirTecnico: (id: string, tecnicoNome: string) => void
  escalonarChamado: (id: string) => void
  cadastrarLocacao: (dados: NovaLocacao) => Locacao
  editarLocacao: (id: string, dados: Partial<NovaLocacao>) => void
  renovarLocacao: (id: string, novaDataFim: string) => void
  encerrarLocacao: (id: string) => void
}

const Ctx = createContext<AppDataContexto | null>(null)

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [chamados, setChamados] = useState<Chamado[]>([])
  const [locacoes, setLocacoes] = useState<Locacao[]>([])
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const agora = HOJE_MOCK
  const autorLogado = useAutorLogado()

  const proximoId = useRef(100)

  const novoId = useCallback((prefixo: string) => {
    proximoId.current += 1
    return `${prefixo}-n${proximoId.current}`
  }, [])

  /* ------------------------------ carga inicial ------------------------------ */
  useEffect(() => {
    let vivo = true
    async function carregar() {
      setCarregando(true)
      setErro(null)
      try {
        const [chs, locs, cls, tecs] = await Promise.all([
          fetchChamados(),
          fetchLocacoes(),
          fetchClientes(),
          fetchTecnicos(),
        ])
        if (!vivo) return
        setChamados(chs)
        setLocacoes(locs)
        setClientes(cls)
        setTecnicos(tecs)
      } catch (e) {
        if (vivo) {
          setErro('Não foi possível carregar os dados do banco. Verifique a conexão.')
          console.error('Falha na carga inicial do banco:', e)
        }
      } finally {
        if (vivo) setCarregando(false)
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [])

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
    (entrada: EntradaChamado, viaPortal = false): Chamado => {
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
        const rec = await pb.collection('chamados').create({
          numero,
          cliente: local.cliente,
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
        const gravado = mapChamado(rec as unknown as Record<string, unknown>)
        setChamados((prev) => prev.map((c) => (c.id === local.id ? gravado : c)))
      }
      gravar().catch((e) => {
        console.error('Falha ao gravar chamado no banco:', e)
        setChamados((prev) => prev.filter((c) => c.id !== local.id))
        setErro('Não foi possível gravar o chamado no banco.')
      })

      return local
    },
    [chamados, locacoes, clientes, tecnicos, agora, novoId],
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
    [chamados, agora, novoId],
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
    [chamados, agora, novoId],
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
    [chamados, agora, novoId],
  )

  /* -------------------------------- locações --------------------------------- */

  const cadastrarLocacao = useCallback(
    (dados: NovaLocacao): Locacao => {
      const idLocal = `temp-${novoId('loc')}`
      const local: Locacao = {
        id: idLocal,
        ...dados,
        status: statusPorVencimento({ ...dados, id: idLocal, status: 'Ativo' }),
      }
      setLocacoes((prev) => [local, ...prev])

      const gravar = async () => {
        const rec = await pb.collection('locacoes').create(toRecord(dados))
        const gravada = mapLocacao(rec as unknown as Record<string, unknown>)
        setLocacoes((prev) => prev.map((l) => (l.id === local.id ? gravada : l)))
      }
      gravar().catch((e) => {
        console.error('Falha ao gravar locação no banco:', e)
        setLocacoes((prev) => prev.filter((l) => l.id !== local.id))
        setErro('Não foi possível gravar a locação no banco.')
      })
      return local
    },
    [novoId],
  )

  const editarLocacao = useCallback((id: string, dados: Partial<NovaLocacao>) => {
    setLocacoes((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l
        const atualizado = { ...l, ...dados }
        return { ...atualizado, status: statusPorVencimento(atualizado) }
      }),
    )
    pb.collection('locacoes')
      .update(id, toRecord(dados))
      .catch((e) => {
        console.error('Falha ao editar locação no banco:', e)
        setErro('Não foi possível atualizar a locação no banco.')
      })
  }, [])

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
        .catch((e) => {
          console.error('Falha ao renovar locação no banco:', e)
          setErro('Não foi possível renovar a locação no banco.')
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
      .catch((e) => {
        console.error('Falha ao encerrar locação no banco:', e)
        setErro('Não foi possível encerrar a locação no banco.')
      })
  }, [])

  const value = useMemo<AppDataContexto>(
    () => ({
      agora,
      carregando,
      seloFonte: 'Dados do banco' as const,
      erro,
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

function formatarISO(data: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}T${p(data.getHours())}:${p(data.getMinutes())}:00`
}
