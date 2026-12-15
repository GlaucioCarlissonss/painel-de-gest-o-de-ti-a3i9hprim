// Tela do Módulo WhatsApp — lista de conversas à esquerda, mensagens à direita.
// Funciona em dois modos:
//   • Conectado — conversas vindas do banco (whatsapp_conversas/mensagens) via
//     pb_hooks, envio real pela Evolution, vínculo/notas/lida persistidos.
//   • Demo — conversas mockadas locais (CONVERSAS_INICIAIS) quando a integração
//     não está configurada (sem segredos da Evolution). Nunca tela de erro.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ClipboardList,
  Link2,
  MessageCircle,
  Plus,
  Search,
  Send,
  Check,
  CheckCheck,
  Info,
  TriangleAlert,
  QrCode,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useAppData } from '@/state/AppDataContext'
import type { Chamado } from '@/data/mockData'
import { BadgeStatusChamado } from '@/components/badgesOperacao'
import LogoIarx from '@/components/LogoIarx'
import BotaoConectarWhatsApp, {
  BadgeConexao,
  type EstadoWhats,
  consultarStatusWhats,
} from '@/components/whatsapp/BotaoConectarWhatsApp'

/* ------------------------------ Tipos locais ------------------------------ */

interface MensagemZap {
  id: string
  autor: 'cliente' | 'atendente'
  texto: string
  hora: string
}

interface ConversaZap {
  id: string
  telefone: string
  contato: string
  chamadoNumero: string | null
  resolvida: boolean
  notas: string
  naoLidas: number
  mensagens: MensagemZap[]
  /** Instância da Evolution que atende esta conversa: define por qual número responder. */
  instancia?: string
}

/** Instância em que o app pode falar: a de um cliente, ou a própria do app. */
interface InstanciaDisponivel {
  instancia: string
  cliente_id: string
  cliente_nome: string
  propria: boolean
}

/* --------------------------- Dados de demonstração --------------------------- */

const CONVERSAS_INICIAIS: ConversaZap[] = [
  {
    id: 'cv1',
    telefone: '+55 11 98877-1201',
    contato: 'Ana Ribeiro (Matriz SP)',
    chamadoNumero: 'CH-1042',
    resolvida: false,
    notas: 'Equipamento travando após atualização.',
    naoLidas: 2,
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'Bom dia! Meu notebook está muito lento desde ontem.',
        hora: '09:12',
      },
      {
        id: 'm2',
        autor: 'atendente',
        texto: 'Bom dia, Ana! Vou verificar e já retorno.',
        hora: '09:13',
      },
      {
        id: 'm3',
        autor: 'cliente',
        texto: 'Aparece uma mensagem de disco cheio também.',
        hora: '09:14',
      },
      {
        id: 'm4',
        autor: 'cliente',
        texto: 'E acho que o carregador esquenta muito.',
        hora: '09:16',
      },
      {
        id: 'm5',
        autor: 'cliente',
        texto: 'Consegue me ajudar hoje?',
        hora: '09:17',
      },
    ],
  },
  {
    id: 'cv2',
    telefone: '+55 11 97744-8890',
    contato: 'Carlos Menezes (Filial RJ)',
    chamadoNumero: 'CH-1040',
    resolvida: false,
    notas: '',
    naoLidas: 1,
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'A impressora da recepção não imprime mais.',
        hora: '08:40',
      },
      { id: 'm2', autor: 'atendente', texto: 'Vamos despachar um técnico hoje.', hora: '08:45' },
      { id: 'm3', autor: 'cliente', texto: 'Pode ser antes das 14h?', hora: '08:52' },
    ],
  },
  {
    id: 'cv3',
    telefone: '+55 21 99123-4456',
    contato: 'Juliana Prado (Filial RJ)',
    chamadoNumero: null,
    resolvida: false,
    notas: '',
    naoLidas: 0,
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'Olá! O monitor do caixa 3 fica piscando.',
        hora: '10:02',
      },
      {
        id: 'm2',
        autor: 'atendente',
        texto: 'Olá, Juliana! Pode me mandar uma foto?',
        hora: '10:05',
      },
      {
        id: 'm3',
        autor: 'cliente',
        texto: 'Mandei no e-mail. O problema é intermitente.',
        hora: '10:06',
      },
    ],
  },
  {
    id: 'cv4',
    telefone: '+55 31 98456-2210',
    contato: 'Marcos Lima (Filial BH)',
    chamadoNumero: 'CH-1035',
    resolvida: true,
    notas: 'Troca de cabo de rede concluída.',
    naoLidas: 0,
    mensagens: [
      { id: 'm1', autor: 'cliente', texto: 'A internet caiu de novo na sala 2.', hora: 'ontem' },
      { id: 'm2', autor: 'atendente', texto: 'Técnico a caminho com cabo novo.', hora: 'ontem' },
      { id: 'm3', autor: 'cliente', texto: 'Voltou! Obrigado.', hora: 'ontem' },
    ],
  },
  {
    id: 'cv5',
    telefone: '+55 41 99677-3321',
    contato: 'Paula Souza (Filial CWB)',
    chamadoNumero: null,
    resolvida: false,
    notas: '',
    naoLidas: 3,
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'Consigo pedir um notebook emprestado essa semana?',
        hora: '11:30',
      },
      { id: 'm2', autor: 'cliente', texto: 'É para uma palestra sexta.', hora: '11:31' },
      { id: 'm3', autor: 'cliente', texto: 'Qual o prazo de entrega?', hora: '11:33' },
    ],
  },
  {
    id: 'cv6',
    telefone: '+55 51 98123-7788',
    contato: 'Rafael Dias (Filial POA)',
    chamadoNumero: 'CH-1028',
    resolvida: true,
    notas: 'Toner substituído.',
    naoLidas: 0,
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'Impressora com pouca tinta, dá pra trocar?',
        hora: 'ontem',
      },
      { id: 'm2', autor: 'atendente', texto: 'Trocado! Algum outro problema?', hora: 'ontem' },
    ],
  },
]

/* --------------------------- Helpers de banco (modo real) --------------------------- */

interface ConversaBanco {
  id: string
  telefone: string
  contato: string
  chamadoNumero: string
  resolvida: boolean
  notas: string
  naoLidas: number
  ultimaMensagemISO: string
  instancia: string
  cliente_id: string
}

interface MensagemBanco {
  id: string
  autor: string
  texto: string
  criadoISO: string
}

const horaDe = (iso: string) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hoje = new Date()
  const mesmoDia = d.toDateString() === hoje.toDateString()
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  return mesmoDia ? hora : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

// Carrega conversas + todas as mensagens do banco e monta o modelo da tela.
async function carregarConversasReais(): Promise<ConversaZap[]> {
  const res = (await pb.send('/backend/v1/whatsapp/conversas', { method: 'GET' })) as {
    conversas?: ConversaBanco[]
  }
  const lista = res.conversas ?? []
  const conversas = await Promise.all(
    lista.map(async (c) => {
      let mensagens: MensagemZap[] = []
      try {
        const r = (await pb.send(`/backend/v1/whatsapp/conversas/${c.id}`, {
          method: 'GET',
        })) as { mensagens?: MensagemBanco[] }
        mensagens = (r.mensagens ?? []).map((m) => ({
          id: m.id,
          autor: m.autor === 'atendente' ? ('atendente' as const) : ('cliente' as const),
          texto: m.texto,
          hora: horaDe(m.criadoISO),
        }))
      } catch {
        mensagens = []
      }
      return {
        id: c.id,
        telefone: c.telefone,
        contato: c.contato || c.telefone,
        chamadoNumero: c.chamadoNumero || null,
        resolvida: c.resolvida,
        notas: c.notas,
        naoLidas: c.naoLidas ?? 0,
        mensagens,
        instancia: c.instancia ?? '',
      }
    }),
  )
  return conversas
}

/* ------------------------------ Componente ------------------------------ */

export default function WhatsAppAtendimento() {
  const { chamados, abrirChamado, clientes } = useAppData()
  const [estadoConexao, setEstadoConexao] = useState<EstadoWhats>('carregando')
  const [detalheConexao, setDetalheConexao] = useState('')
  const [modoReal, setModoReal] = useState(false)
  const [conversas, setConversas] = useState<ConversaZap[]>(CONVERSAS_INICIAIS)
  const [carregandoConversas, setCarregandoConversas] = useState(false)
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [filtroChamado, setFiltroChamado] = useState('todos')
  const [novaMensagem, setNovaMensagem] = useState('')
  const [dialogoVinculo, setDialogoVinculo] = useState(false)
  const [chamadoEscolhido, setChamadoEscolhido] = useState('')
  const [dialogoNovo, setDialogoNovo] = useState(false)
  const [descricaoNovo, setDescricaoNovo] = useState('')
  // Instâncias em que este app pode falar. Vazio = ainda não carregou.
  const [instancias, setInstancias] = useState<InstanciaDisponivel[]>([])
  const [instanciaAtiva, setInstanciaAtiva] = useState('')
  const [filtroInstancia, setFiltroInstancia] = useState('')
  const fimMensagensRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = 'WhatsApp | Serviços & Atendimento'
  }, [])

  // Estado da conexão: 1 consulta ao abrir e nova consulta quando muda o número
  // escolhido — o badge tem de refletir o número que vai enviar, não outro.
  useEffect(() => {
    let ativo = true
    consultarStatusWhats(instanciaAtiva || undefined).then((s) => {
      if (!ativo) return
      setEstadoConexao(s.estado)
      setDetalheConexao(s.detalhe ?? '')
      if (s.estado === 'conectado') setModoReal(true)
      if (s.estado === 'nao_configurado') setModoReal(false)
    })
    return () => {
      ativo = false
    }
  }, [instanciaAtiva])

  // Instâncias: quem pode falar por qual número. O backend NÃO tem instância
  // padrão — sem escolher, o envio é recusado com 400, de propósito.
  useEffect(() => {
    let ativo = true
    pb.send('/backend/v1/whatsapp/instancias', { method: 'GET' })
      .then((r) => {
        if (!ativo) return
        const d = r as { disponiveis?: InstanciaDisponivel[]; propria?: string }
        const lista = d.disponiveis ?? []
        setInstancias(lista)
        const propria = lista.find((i) => i.instancia === d.propria)
        setInstanciaAtiva((atual) => atual || propria?.instancia || lista[0]?.instancia || '')
      })
      .catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [])

  // Conversas: em modo real puxa do banco; em Demo usa as mockadas.
  useEffect(() => {
    if (!modoReal) {
      setConversas(CONVERSAS_INICIAIS)
      return
    }
    let ativo = true
    setCarregandoConversas(true)
    carregarConversasReais()
      .then((cs) => {
        if (ativo && cs.length > 0) setConversas(cs)
      })
      .catch(() => {
        if (ativo) toast.error('Falha ao carregar conversas do banco — exibindo demo.')
      })
      .finally(() => {
        if (ativo) setCarregandoConversas(false)
      })
    return () => {
      ativo = false
    }
  }, [modoReal])

  // Marca como lida ao abrir uma conversa com não lidas (persistido no real).
  useEffect(() => {
    if (!selecionadaId) return
    const alvo = conversas.find((c) => c.id === selecionadaId)
    if (!alvo || alvo.naoLidas === 0) return
    setConversas((cs) => cs.map((c) => (c.id === alvo.id ? { ...c, naoLidas: 0 } : c)))
    if (modoReal) {
      void pb
        .send(`/backend/v1/whatsapp/conversas/${alvo.id}`, {
          method: 'POST',
          body: { marcarLida: true },
        })
        .catch(() => undefined)
    }
  }, [selecionadaId]) // eslint-disable-line react-hooks/exhaustive-deps

  const selecionada = conversas.find((c) => c.id === selecionadaId) ?? null

  useEffect(() => {
    fimMensagensRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [selecionada?.mensagens.length])

  const totalNaoLidas = useMemo(
    () => conversas.reduce((s, c) => s + (c.naoLidas > 0 ? 1 : 0), 0),
    [conversas],
  )
  const totalNaoLidasMsgs = useMemo(
    () => conversas.reduce((s, c) => s + c.naoLidas, 0),
    [conversas],
  )

  const numerosComChamado = useMemo(
    () => Array.from(new Set(conversas.map((c) => c.chamadoNumero).filter(Boolean) as string[])),
    [conversas],
  )

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return conversas.filter((c) => {
      if (filtroInstancia && c.instancia !== filtroInstancia) return false
      if (filtroChamado === 'com_chamado' && !c.chamadoNumero) return false
      if (filtroChamado === 'sem_chamado' && c.chamadoNumero) return false
      if (filtroChamado === 'nao_lidas' && c.naoLidas === 0) return false
      if (filtroChamado.startsWith('chamado:')) {
        const num = filtroChamado.slice('chamado:'.length)
        if (c.chamadoNumero !== num) return false
      }
      if (!t) return true
      return (
        c.contato.toLowerCase().includes(t) ||
        c.telefone.includes(t) ||
        (c.chamadoNumero ?? '').toLowerCase().includes(t)
      )
    })
  }, [conversas, busca, filtroChamado, filtroInstancia])

  /* --------------------------- Ações --------------------------- */

  const enviarMensagem = async () => {
    const texto = novaMensagem.trim()
    if (!texto || !selecionada) return
    const agora = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })
    const msg: MensagemZap = { id: `m${Date.now()}`, autor: 'atendente', texto, hora: agora }
    setConversas((cs) =>
      cs.map((c) => (c.id === selecionada.id ? { ...c, mensagens: [...c.mensagens, msg] } : c)),
    )
    setNovaMensagem('')
    if (modoReal) {
      const instancia = selecionada.instancia || instanciaAtiva
      if (!instancia) {
        toast.error('Escolha por qual número enviar antes de mandar a mensagem.')
        return
      }
      try {
        const r = (await pb.send('/backend/v1/whatsapp/enviar', {
          method: 'POST',
          body: { numero: selecionada.telefone, texto, instancia },
        })) as { gravada?: boolean; detalhe_gravacao?: string }
        if (r.gravada === false) {
          toast.warning('Saiu pelo WhatsApp, mas não foi registrada na conversa.')
        }
      } catch {
        toast.error('Falha ao enviar pela API — mensagem visível só no painel.')
      }
    }
  }

  const vincular = async () => {
    if (!selecionada || !chamadoEscolhido) return
    setConversas((cs) =>
      cs.map((c) => (c.id === selecionada.id ? { ...c, chamadoNumero: chamadoEscolhido } : c)),
    )
    toast.success(`Conversa vinculada ao chamado ${chamadoEscolhido}.`)
    setDialogoVinculo(false)
    setChamadoEscolhido('')
    if (modoReal) {
      await pb
        .send(`/backend/v1/whatsapp/conversas/${selecionada.id}`, {
          method: 'POST',
          body: { chamadoNumero: chamadoEscolhido },
        })
        .catch(() => toast.error('Falha ao salvar vínculo no banco.'))
    }
  }

  const abrirNovoChamado = async () => {
    if (!selecionada || !descricaoNovo.trim()) return
    const primeira = selecionada.mensagens.find((m) => m.autor === 'cliente')?.texto ?? ''
    // Resolve o cliente pelo contato quando o nome casa com o cadastro; se não
    // casar, grava só o nome (texto) como hoje — sem quebrar o fluxo.
    const clienteResolvido = clientes.find(
      (c) =>
        c.nome === selecionada.contato ||
        selecionada.contato.toLowerCase().startsWith(c.nome.toLowerCase()),
    )
    const criado = abrirChamado({
      clienteNome: clienteResolvido?.nome ?? selecionada.contato,
      clienteId: clienteResolvido?.id,
      tipo: 'Suporte N1',
      descricao: `[WhatsApp ${selecionada.telefone}] ${descricaoNovo.trim()}`,
      equipamento: primeira || undefined,
    })
    toast.success(
      `Chamado ${criado.numero} aberto (${criado.tipo}, prioridade ${criado.prioridade}, SLA ${criado.slaHoras}h).`,
    )
    setConversas((cs) =>
      cs.map((c) => (c.id === selecionada.id ? { ...c, chamadoNumero: criado.numero } : c)),
    )
    setDialogoNovo(false)
    setDescricaoNovo('')
    if (modoReal) {
      await pb
        .send(`/backend/v1/whatsapp/conversas/${selecionada.id}`, {
          method: 'POST',
          body: { chamadoNumero: criado.numero },
        })
        .catch(() => toast.error('Falha ao salvar vínculo no banco.'))
    }
  }

  const marcarResolvida = async () => {
    if (!selecionada) return
    const novoValor = !selecionada.resolvida
    setConversas((cs) =>
      cs.map((c) => (c.id === selecionada.id ? { ...c, resolvida: novoValor } : c)),
    )
    toast.success(novoValor ? 'Conversa marcada como resolvida.' : 'Conversa reaberta.')
    if (modoReal) {
      await pb
        .send(`/backend/v1/whatsapp/conversas/${selecionada.id}`, {
          method: 'POST',
          body: { resolvida: novoValor },
        })
        .catch(() => toast.error('Falha ao salvar no banco.'))
    }
  }

  const salvarNotas = async (notas: string) => {
    if (!selecionada) return
    setConversas((cs) => cs.map((c) => (c.id === selecionada.id ? { ...c, notas } : c)))
    if (modoReal) {
      await pb
        .send(`/backend/v1/whatsapp/conversas/${selecionada.id}`, {
          method: 'POST',
          body: { notas },
        })
        .catch(() => undefined)
    }
  }

  const aposConectar = useCallback(() => {
    consultarStatusWhats(instanciaAtiva || undefined).then((s) => {
      setEstadoConexao(s.estado)
      setDetalheConexao(s.detalhe ?? '')
      if (s.estado === 'conectado') setModoReal(true)
    })
  }, [instanciaAtiva])

  const ehDemo = estadoConexao === 'nao_configurado' || !modoReal

  /* --------------------------- Render --------------------------- */

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-iarx-azul-marinho">
            <MessageCircle className="w-6 h-6 text-iarx-azul-claro" aria-hidden /> WhatsApp
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Atendimento via WhatsApp. Busque conversas, acompanhe não lidas, vincule a um chamado
            existente ou abra um novo a partir do atendimento.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <BadgeConexao estado={estadoConexao} />
          <BotaoConectarWhatsApp
            estado={estadoConexao}
            aoConectar={aposConectar}
            instancia={instanciaAtiva}
          />
        </div>
      </div>

      {/* Aviso discreto do modo Demo — nunca um erro */}
      {ehDemo && (
        <div
          className="flex items-start gap-2 rounded-lg border border-iarx-amarelo-escuro/30 bg-iarx-amarelo-claro px-3 py-2 text-xs text-iarx-azul-marinho"
          role="status"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
          <p>
            <strong>Modo demonstração:</strong> as conversas abaixo são de exemplo. Para receber e
            enviar mensagens reais, configure os segredos{' '}
            <code className="font-mono text-[11px]">EVOLUTION_API_URL</code> e{' '}
            <code className="font-mono text-[11px]">EVOLUTION_API_KEY</code> no painel Skip Cloud e
            clique em <strong>Conectar WhatsApp</strong>.
            {detalheConexao && estadoConexao !== 'nao_configurado' && (
              <> Detalhe: {detalheConexao}</>
            )}
          </p>
        </div>
      )}
      {estadoConexao === 'conectado' && (
        <div
          className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
          role="status"
        >
          <QrCode className="w-4 h-4 shrink-0" aria-hidden />
          Conectado à Evolution API — conversas do banco, envio real de mensagens e vínculos
          persistidos.
        </div>
      )}

      <div className="grid lg:grid-cols-[340px_1fr] gap-4 items-start">
        {/* Lista de conversas (esquerda) */}
        <section
          aria-label="Conversas"
          className="rounded-xl border border-slate-200 bg-white flex flex-col h-[70dvh] min-h-[420px]"
        >
          <div className="p-3 border-b border-slate-200 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar contato, telefone ou chamado"
                aria-label="Buscar conversas"
                className="pl-9 text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <label htmlFor="zap-filtro" className="sr-only">
                Filtrar conversas
              </label>
              <select
                id="zap-filtro"
                value={filtroChamado}
                onChange={(e) => setFiltroChamado(e.target.value)}
                className="text-xs rounded-md border border-slate-300 bg-white px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-iarx-azul-claro"
              >
                <option value="todos">Todas ({conversas.length})</option>
                <option value="nao_lidas">Não lidas ({totalNaoLidasMsgs} msgs)</option>
                <option value="com_chamado">Com chamado vinculado</option>
                <option value="sem_chamado">Sem chamado</option>
                {numerosComChamado.map((num) => (
                  <option key={num} value={`chamado:${num}`}>
                    Chamado {num}
                  </option>
                ))}
              </select>
              <label htmlFor="zap-instancia" className="sr-only">
                Filtrar por número
              </label>
              <select
                id="zap-instancia"
                value={filtroInstancia}
                onChange={(e) => setFiltroInstancia(e.target.value)}
                className="text-xs rounded-md border border-slate-300 bg-white px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-iarx-azul-claro"
              >
                <option value="">Todos os números</option>
                {instancias.map((i) => (
                  <option key={i.instancia} value={i.instancia}>
                    {i.propria
                      ? `Desk de TI (${i.instancia})`
                      : `${i.cliente_nome} (${i.instancia})`}
                  </option>
                ))}
              </select>
              {(filtroChamado !== 'todos' || busca || filtroInstancia) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFiltroChamado('todos')
                    setBusca('')
                    setFiltroInstancia('')
                  }}
                  className="h-7 px-2 text-xs text-slate-500"
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          </div>
          <ul className="flex-1 overflow-y-auto divide-y divide-slate-100" role="list">
            {carregandoConversas && (
              <li className="p-3 text-sm text-slate-500">Carregando conversas do banco…</li>
            )}
            {filtradas.map((c) => {
              const ultima = c.mensagens[c.mensagens.length - 1]
              const ativa = c.id === selecionadaId
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelecionadaId(c.id)}
                    aria-current={ativa}
                    className={cn(
                      'w-full text-left px-3 py-2.5 flex flex-col gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-iarx-azul-claro',
                      ativa ? 'bg-iarx-azul-claro-claro/20' : 'hover:bg-slate-50',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate flex-1">
                        {c.contato}
                      </span>
                      {c.naoLidas > 0 && (
                        <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[10px] font-bold bg-iarx-vermelho text-white">
                          {c.naoLidas}
                        </span>
                      )}
                      {c.chamadoNumero && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-iarx-azul-marinho text-iarx-amarelo-claro">
                          {c.chamadoNumero}
                        </span>
                      )}
                      {c.resolvida && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                          resolvida
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 truncate flex-1">
                        {ultima?.texto ?? '—'}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">{ultima?.hora}</span>
                    </div>
                  </button>
                </li>
              )
            })}
            {!carregandoConversas && filtradas.length === 0 && (
              <li className="p-3 text-sm text-slate-500">Nenhuma conversa encontrada.</li>
            )}
          </ul>
        </section>

        {/* Área de mensagens (direita) */}
        {selecionada ? (
          <section
            aria-label="Mensagens da conversa"
            className="rounded-xl border border-slate-200 bg-white flex flex-col h-[70dvh] min-h-[420px]"
          >
            <header className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-200">
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                aria-label="Voltar para a lista de conversas"
                onClick={() => setSelecionadaId(null)}
              >
                <ArrowLeft className="w-4 h-4" />
              </Button>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 truncate">{selecionada.contato}</p>
                <p className="text-xs text-slate-500 font-mono">
                  {selecionada.telefone}
                  {selecionada.instancia ? ` · ${selecionada.instancia}` : ''}
                </p>
              </div>
              {selecionada.chamadoNumero && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-iarx-amarelo-claro border border-iarx-amarelo-escuro/30 text-iarx-azul-marinho text-xs font-semibold">
                  <Link2 className="w-3.5 h-3.5" aria-hidden /> {selecionada.chamadoNumero}
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDialogoVinculo(true)}
                className="gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden />
                {selecionada.chamadoNumero ? 'Trocar vínculo' : 'Vincular a chamado'}
              </Button>
              <Button
                size="sm"
                onClick={() => setDialogoNovo(true)}
                className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden /> Abrir chamado
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void marcarResolvida()}
                className="gap-1.5"
              >
                <Check className="w-3.5 h-3.5" aria-hidden />
                {selecionada.resolvida ? 'Reabrir' : 'Resolver'}
              </Button>
            </header>

            {/* Histórico por telefone */}
            {(() => {
              const historicos = conversas.filter(
                (c) => c.telefone === selecionada.telefone && c.id !== selecionada.id,
              )
              if (historicos.length === 0) return null
              return (
                <div className="px-4 py-2 text-xs text-slate-500 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
                  <TriangleAlert className="w-3.5 h-3.5 text-iarx-amarelo-escuro" aria-hidden />
                  <span>
                    Histórico do número {selecionada.telefone}: {historicos.length} outra(s)
                    conversa(s).
                  </span>
                  {historicos.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setSelecionadaId(h.id)}
                      className="underline hover:text-iarx-azul-claro-escuro"
                    >
                      {h.chamadoNumero ?? h.contato}
                    </button>
                  ))}
                </div>
              )
            })()}

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#ECE5DD]/40">
              {selecionada.mensagens.map((m) => (
                <div
                  key={m.id}
                  className={cn('flex', m.autor === 'atendente' ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={cn(
                      'max-w-[70%] rounded-xl px-3 py-2 text-sm shadow-sm',
                      m.autor === 'atendente'
                        ? 'bg-iarx-azul-claro-claro/40 text-iarx-azul-marinho'
                        : 'bg-white text-slate-800 border border-slate-200',
                    )}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                    <p className="text-[10px] text-slate-500 text-right mt-0.5 flex items-center gap-1 justify-end">
                      {m.hora}
                      {m.autor === 'atendente' && <CheckCheck className="w-3 h-3" aria-hidden />}
                    </p>
                  </div>
                </div>
              ))}
              <div ref={fimMensagensRef} />
            </div>

            <div className="p-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="zap-numero-envio" className="text-slate-500 shrink-0">
                  Responder por
                </label>
                <select
                  id="zap-numero-envio"
                  value={selecionada.instancia || instanciaAtiva}
                  onChange={(e) => {
                    const valor = e.target.value
                    setInstanciaAtiva(valor)
                    // A escolha vale para ESTA conversa: fica no registro, e o
                    // próximo envio sai por esse número sem adivinhar.
                    setConversas((cs) =>
                      cs.map((c) => (c.id === selecionada.id ? { ...c, instancia: valor } : c)),
                    )
                    if (modoReal) {
                      void pb
                        .send(`/backend/v1/whatsapp/conversas/${selecionada.id}`, {
                          method: 'POST',
                          body: { instancia: valor },
                        })
                        .catch(() => toast.error('Falha ao salvar o número da conversa.'))
                    }
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 focus:outline-none focus:ring-2 focus:ring-iarx-azul-claro"
                >
                  {instancias.length === 0 && <option value="">Carregando…</option>}
                  {instancias.map((i) => (
                    <option key={i.instancia} value={i.instancia}>
                      {i.propria
                        ? `Desk de TI · ${i.instancia}`
                        : `${i.cliente_nome} · ${i.instancia}`}
                    </option>
                  ))}
                </select>
                {!selecionada.instancia && (
                  <span className="text-iarx-amarelo-escuro">
                    conversa sem número de origem — confirme antes de enviar
                  </span>
                )}
              </div>
              <div className="flex items-end gap-2">
                <label htmlFor="zap-msg" className="sr-only">
                  Nova mensagem
                </label>
                <Textarea
                  id="zap-msg"
                  value={novaMensagem}
                  onChange={(e) => setNovaMensagem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void enviarMensagem()
                    }
                  }}
                  placeholder="Escreva a mensagem do atendimento…"
                  className="min-h-10"
                />
                <Button
                  onClick={() => void enviarMensagem()}
                  aria-label="Enviar mensagem"
                  disabled={!novaMensagem.trim()}
                  className="bg-iarx-azul-claro hover:bg-iarx-azul-claro-escuro"
                >
                  <Send className="w-4 h-4" aria-hidden />
                </Button>
              </div>
              <div>
                <label
                  htmlFor="zap-notas"
                  className="text-[11px] font-semibold uppercase tracking-wide text-slate-400"
                >
                  Notas internas
                </label>
                <Input
                  id="zap-notas"
                  value={selecionada.notas}
                  onChange={(e) => void salvarNotas(e.target.value)}
                  placeholder="Anotação sobre o atendimento…"
                  className="text-sm"
                />
              </div>
            </div>
          </section>
        ) : (
          <section
            aria-label="Nenhuma conversa selecionada"
            className="rounded-xl border border-dashed border-slate-300 bg-white/50 h-[70dvh] min-h-[420px] flex flex-col items-center justify-center gap-3 text-slate-500"
          >
            <MessageCircle className="w-10 h-10" aria-hidden />
            <p className="text-sm">Selecione uma conversa à esquerda para ver as mensagens.</p>
          </section>
        )}
      </div>

      {/* --------------------------- Diálogo vincular --------------------------- */}
      <Dialog open={dialogoVinculo} onOpenChange={setDialogoVinculo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vincular conversa a um chamado</DialogTitle>
            <DialogDescription>
              Escolha o chamado existente que representa este atendimento.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="zap-chamado">Chamado</Label>
            <select
              id="zap-chamado"
              value={chamadoEscolhido}
              onChange={(e) => setChamadoEscolhido(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-iarx-azul-claro"
            >
              <option value="">Selecione…</option>
              {chamados.map((c) => (
                <option key={c.id} value={c.numero}>
                  {c.numero} · {c.cliente} · {c.status}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoVinculo(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void vincular()}
              disabled={!chamadoEscolhido}
              className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro"
            >
              <ClipboardList className="w-4 h-4 mr-1" aria-hidden /> Vincular
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --------------------------- Diálogo novo chamado --------------------------- */}
      <Dialog open={dialogoNovo} onOpenChange={setDialogoNovo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Abrir novo chamado a partir da conversa</DialogTitle>
            <DialogDescription>
              A descrição vai com o prefixo do telefone. O classificador define tipo, prioridade e
              SLA automaticamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="zap-descricao">Descrição do problema</Label>
            <Textarea
              id="zap-descricao"
              value={descricaoNovo}
              onChange={(e) => setDescricaoNovo(e.target.value)}
              placeholder="Ex.: Notebook lento e com aviso de disco cheio."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoNovo(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void abrirNovoChamado()}
              className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro"
            >
              <Plus className="w-4 h-4 mr-1" aria-hidden /> Abrir chamado
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <footer className="flex items-center gap-2 text-xs text-slate-400">
        <LogoIarx wordmark={false} className="[&_svg]:h-4 [&_svg]:w-4" />
        Serviços & Atendimento · Módulo WhatsApp
      </footer>
    </div>
  )
}
