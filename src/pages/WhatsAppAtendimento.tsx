// Tela do Módulo WhatsApp — atendimento mockado para demonstração (dados
// locais, sem integração real com a API do WhatsApp Business). Estrutura
// espelha o service desk: lista de conversas à esquerda, mensagens à direita,
// vínculo com chamado existente e abertura de novo chamado (classificador
// existente em lib/regras). Histórico por telefone é o conjunto de conversas
// do mesmo número.
import { useEffect, useMemo, useState } from 'react'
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
} from 'lucide-react'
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
import { usePapelAtual } from '@/state/usePapelAtual'
import { classificarChamado } from '@/lib/regras'
import { hoje } from '@/lib/hoje'
import type { Chamado, PrioridadeChamado } from '@/data/mockData'
import { BadgeStatusChamado } from '@/components/badgesOperacao'
import LogoIarx from '@/components/LogoIarx'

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
  mensagens: MensagemZap[]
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
        autor: 'atendente',
        texto: 'Entendi. Vou abrir um chamado com esse detalhe.',
        hora: '09:15',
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
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'A impressora da recepção não imprime mais.',
        hora: '08:40',
      },
      { id: 'm2', autor: 'atendente', texto: 'Vamos despachar um técnico hoje.', hora: '08:45' },
    ],
  },
  {
    id: 'cv3',
    telefone: '+55 21 99123-4456',
    contato: 'Juliana Prado (Filial RJ)',
    chamadoNumero: null,
    resolvida: false,
    notas: '',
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
    mensagens: [
      { id: 'm1', autor: 'cliente', texto: 'A internet caiu de novo na sala 2.', hora: 'ontem' },
      { id: 'm2', autor: 'atendente', texto: 'Técnico a caminho com cabo novo.', hora: 'ontem' },
      { id: 'm3', autor: 'cliente', texto: 'Voltou! Obrigado.', hora: 'ontem' },
      etapa,
    ],
  },
  {
    id: 'cv5',
    telefone: '+55 41 99677-3321',
    contato: 'Paula Souza (Filial CWB)',
    chamadoNumero: null,
    resolvida: false,
    notas: '',
    mensagens: [
      {
        id: 'm1',
        autor: 'cliente',
        texto: 'Consigo pedir um notebook emprestado essa semana?',
        hora: '11:30',
      },
    ],
  },
  {
    id: 'cv6',
    telefone: '+55 51 98123-7788',
    contato: 'Rafael Dias (Filial POA)',
    chamadoNumero: 'CH-1028',
    resolvida: true,
    notas: 'Toner substituído.',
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

/* ------------------------------ Componente ------------------------------ */

export default function WhatsAppAtendimento() {
  const { chamados, criarChamado } = useAppData()
  const papel = usePapelAtual()
  const [conversas, setConversas] = useState<ConversaZap[]>(CONVERSAS_INICIAIS)
  const [selecionadaId, setSelecionadaId] = useState<string | null>(
    CONVERSAS_INICIAIS[0]?.id ?? null,
  )
  const [busca, setBusca] = useState('')
  const [novaMensagem, setNovaMensagem] = useState('')
  const [dialogoVinculo, setDialogoVinculo] = useState(false)
  const [chamadoEscolhido, setChamadoEscolhido] = useState('')
  const [dialogoNovo, setDialogoNovo] = useState(false)
  const [descricaoNovo, setDescricaoNovo] = useState('')

  useEffect(() => {
    document.title = 'WhatsApp | Service Desk IARX'
  }, [])

  const selecionada = conversas.find((c) => c.id === selecionadaId) ?? null

  const historicosDoNumero = useMemo(
    () => conversas.filter((c) => c.telefone === selecionada?.telefone),
    [conversas, selecionada],
  )

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase()
    if (!t) return conversas
    return conversas.filter(
      (c) =>
        c.contato.toLowerCase().includes(t) ||
        c.telefone.includes(t) ||
        (c.chamadoNumero ?? '').toLowerCase().includes(t),
    )
  }, [conversas, busca])

  /* --------------------------- Ações --------------------------- */

  const enviarMensagem = () => {
    const texto = novaMensagem.trim()
    if (!texto || !selecionada) return
    setConversas((cs) =>
      cs.map((c) =>
        c.id === selecionada.id
          ? {
              ...c,
              mensagens: [
                ...c.mensagens,
                {
                  id: `m${Date.now()}`,
                  autor: 'atendente' as const,
                  texto,
                  hora: new Date().toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                },
              ],
            }
          : c,
      ),
    )
    setNovaMensagem('')
  }

  const vincular = () => {
    if (!selecionada || !chamadoEscolhido) return
    setConversas((cs) =>
      cs.map((c) => (c.id === selecionada.id ? { ...c, chamadoNumero: chamadoEscolhido } : c)),
    )
    toast.success(`Conversa vinculada ao chamado ${chamadoEscolhido}.`)
    setDialogoVinculo(false)
    setChamadoEscolhido('')
  }

  const abrirNovoChamado = async () => {
    if (!selecionada || !descricaoNovo.trim()) return
    const primeira = selecionada.mensagens.find((m) => m.autor === 'cliente')?.texto ?? ''
    const entrada = {
      descricao: descricaoNovo.trim(),
      cliente: selecionada.contato,
      equipamento: primeira,
    }
    const resultado = classificarChamado(entrada)
    try {
      await criarChamado({
        numero: '',
        cliente: selecionada.contato,
        equipamento: primeira,
        tipo: resultado.tipo,
        prioridade: resultado.prioridade as PrioridadeChamado,
        status: 'Aberto',
        aberturaISO: new Date().toISOString(),
        slaHoras: resultado.slaHoras,
        prazoISO: resultado.prazoISO,
        descricao: `[WhatsApp ${selecionada.telefone}] ${descricaoNovo.trim()}`,
        tecnico: '',
        abertoViaPortal: false,
        timeline: [],
      } as unknown as Chamado)
      toast.success(`Chamado aberto (${resultado.tipo}, prioridade ${resultado.prioridade}).`)
      setDialogoNovo(false)
      setDescricaoNovo('')
    } catch {
      toast.error('Falha ao abrir o chamado.')
    }
  }

  const marcarResolvida = () => {
    if (!selecionada) return
    setConversas((cs) =>
      cs.map((c) => (c.id === selecionada.id ? { ...c, resolvida: !c.resolvida } : c)),
    )
    toast.success(selecionada.resolvida ? 'Conversa reaberta.' : 'Conversa marcada como resolvida.')
  }

  const salvarNotas = (notas: string) => {
    if (!selecionada) return
    setConversas((cs) => cs.map((c) => (c.id === selecionada.id ? { ...c, notas } : c)))
  }

  /* --------------------------- Render --------------------------- */

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-iarx-azul-marinho">
            <MessageCircle className="w-6 h-6 text-iarx-azul-claro" aria-hidden /> WhatsApp
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Atendimento via WhatsApp (demonstração com dados mockados). Vincule a conversa a um
            chamado existente ou abra um novo a partir dela.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-iarx-amarelo-claro border border-iarx-amarelo-escuro/30 text-iarx-azul-marinho text-xs font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-iarx-vermelho animate-pulse" /> Demonstração
        </span>
      </div>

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
          </div>
          <ul className="flex-1 overflow-y-auto divide-y divide-slate-100" role="list">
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
            {filtradas.length === 0 && (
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
                <p className="text-xs text-slate-500 font-mono">{selecionada.telefone}</p>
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
              <Button variant="outline" size="sm" onClick={marcarResolvida} className="gap-1.5">
                <Check className="w-3.5 h-3.5" aria-hidden />
                {selecionada.resolvida ? 'Reabrir' : 'Resolver'}
              </Button>
            </header>

            {/* Histórico por telefone */}
            {historicosDoNumero.length > 1 && (
              <p className="px-4 py-2 text-xs text-slate-500 bg-slate-50 border-b border-slate-200">
                Histórico do número: {historicosDoNumero.length} conversas registradas.
              </p>
            )}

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
            </div>

            <div className="p-3 border-t border-slate-200 space-y-2">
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
                      enviarMensagem()
                    }
                  }}
                  placeholder="Escreva a mensagem do atendimento…"
                  className="min-h-10"
                />
                <Button
                  onClick={enviarMensagem}
                  aria-label="Enviar mensagem"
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
                  onChange={(e) => salvarNotas(e.target.value)}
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
              onClick={vincular}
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
        Service Desk IARX · Módulo WhatsApp (dados de demonstração)
      </footer>
      {papel === 'tecnico' && null}
    </div>
  )
}
