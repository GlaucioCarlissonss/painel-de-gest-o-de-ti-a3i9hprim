// Painel de Gestão à Vista (Painel TV) — tela pública /tv, sem login.
// Padrão do projeto de referência STI.IARX: tela cheia em fundo escuro com
// identidade IARX, relógio ao vivo e blocos que autorrotam a cada 15s com
// barra de progresso. Os dados vêm SEMPRE da rota pública por token
// GET /backend/v1/paineis-tv/exibir/{token} (backend já calcula tudo) —
// nada de useAppData autenticado aqui.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MonitorPlay, RadioTower, AlertTriangle, RefreshCw } from 'lucide-react'
import { BarrasIarx, IARX } from '@/components/LogoIarx'
import {
  exibirPainel,
  ROTULO_BLOCO,
  type ExibicaoTv,
  type BlocoTv,
  type ChamadoRisco,
  type LocacaoAlerta,
} from '@/services/paineisTv'
import { cn } from '@/lib/utils'

/** Token especial aceito pelo hook: devolve o primeiro painel ativo. */
const TOKEN_PADRAO = 'padrao'
/** Intervalo de re-busca dos dados (mantém a TV fresca sem recarregar a página). */
const MS_REBUSCA = 45_000
/** Duração da animação da barra de progresso de rotação de cada bloco. */
const DURACAO_BARRA = 15

const CORES_STATUS: Record<string, string> = {
  Aberto: IARX.amarelo,
  'Em Atendimento': IARX.azulClaro,
  Escalonado: IARX.vermelho,
  Resolvido: '#3FA45B',
  Fechado: '#64748B',
}

const fmtDataExtenso = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
})

const fmtHora = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

function rotuloEstadoRisco(c: ChamadoRisco): string {
  if (c.estado === 'vencido') {
    const min = Math.abs(c.restanteMin)
    return min >= 60
      ? `Vencido há ${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}min` : ''}`
      : `Vencido há ${min}min`
  }
  return c.restanteMin >= 60
    ? `Restam ${Math.floor(c.restanteMin / 60)}h${c.restanteMin % 60 ? ` ${c.restanteMin % 60}min` : ''}`
    : `Restam ${Math.max(c.restanteMin, 0)}min`
}

function rotuloLocacao(l: LocacaoAlerta): string {
  if (l.diasRestantes < 0) return `Vencida há ${Math.abs(l.diasRestantes)}d`
  if (l.diasRestantes === 0) return 'Vence hoje'
  return `Vence em ${l.diasRestantes}d`
}

/** Um bloco que autorrota: mostra um item por vez, com barra de progresso. */
function BlocoRotativo<T>({
  itens,
  intervalo,
  render,
  vazio,
}: {
  itens: T[]
  intervalo: number
  render: (item: T, indice: number, total: number) => React.ReactNode
  vazio: string
}) {
  const [indice, setIndice] = useState(0)
  const total = itens.length

  useEffect(() => {
    setIndice(0)
  }, [itens])

  useEffect(() => {
    if (total <= 1) return
    const t = window.setInterval(() => setIndice((i) => (i + 1) % total), intervalo * 1000)
    return () => window.clearInterval(t)
  }, [total, intervalo])

  if (total === 0) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500">
        <span className="text-sm">{vazio}</span>
      </div>
    )
  }
  const atual = Math.min(indice, total - 1)
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 flex flex-col justify-center">
        {render(itens[atual], atual, total)}
      </div>
      {total > 1 && (
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div
            key={`${atual}-${total}`}
            className="h-full rounded-full bg-iarx-amarelo motion-reduce:animate-none"
            style={{
              width: total > 1 ? '100%' : '0%',
              animation: `tv-progress ${intervalo}s linear forwards`,
            }}
          />
        </div>
      )}
    </div>
  )
}

/** Contador grande com rótulo (bloco "Chamados por status"). */
function CartaoContagem({ rotulo, valor, cor }: { rotulo: string; valor: number; cor: string }) {
  return (
    <div
      className="flex-1 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center"
      style={{ borderTop: `3px solid ${cor}` }}
    >
      <p className="text-4xl font-bold tabular-nums" style={{ color: cor }}>
        {valor}
      </p>
      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {rotulo}
      </p>
    </div>
  )
}

export function PainelTv() {
  const [dados, setDados] = useState<ExibicaoTv | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [agora, setAgora] = useState(() => new Date())
  const tokenUrl = useMemo(() => {
    const p = new URLSearchParams(window.location.search).get('t')
    return p && p.trim() ? p.trim() : TOKEN_PADRAO
  }, [])
  const carregarRef = useRef<() => void>(() => {})

  const carregar = useCallback(async () => {
    try {
      const res = await exibirPainel(tokenUrl)
      setDados(res)
      setErro(null)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar o painel.')
    } finally {
      setCarregando(false)
    }
  }, [tokenUrl])

  carregarRef.current = carregar

  // Relógio ao vivo (1s).
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 1000)
    return () => window.clearInterval(t)
  }, [])

  // Busca inicial + re-busca periódica dos dados (sem recarregar a página).
  useEffect(() => {
    carregarRef.current()
    const t = window.setInterval(() => carregarRef.current(), MS_REBUSCA)
    return () => window.clearInterval(t)
  }, [tokenUrl])

  const painel = dados?.painel
  const blocosAtivos = useMemo(() => painel?.blocos ?? [], [painel])
  const intervalo =
    painel?.intervaloSegundos && painel.intervaloSegundos >= 5
      ? painel.intervaloSegundos
      : DURACAO_BARRA
  const d = dados?.dados

  const corpoBloco = useCallback(
    (bloco: BlocoTv) => {
      switch (bloco) {
        case 'atendimento': {
          const entradas = Object.entries(d?.contagensPorStatus ?? {}).filter(([, v]) => v > 0)
          const total = entradas.reduce((s, [, v]) => s + v, 0)
          return (
            <div className="h-full">
              <p className="mb-3 text-sm text-slate-400">
                Total de <span className="font-bold text-white">{total}</span> chamado(s) na fila
              </p>
              {entradas.length === 0 ? (
                <p className="text-slate-500">Nenhum chamado aberto no momento. 🎉</p>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {entradas.map(([st, v]) => (
                    <CartaoContagem
                      key={st}
                      rotulo={st}
                      valor={v}
                      cor={CORES_STATUS[st] ?? IARX.azulClaro}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        }
        case 'sla':
          return (
            <BlocoRotativo
              itens={d?.emRisco ?? []}
              intervalo={intervalo}
              vazio="Nenhum chamado em risco de SLA. Tudo dentro do prazo! ✔"
              render={(c) => (
                <div className="flex h-full flex-col justify-center">
                  <div className="flex items-baseline gap-3">
                    <span className="text-5xl font-bold tabular-nums text-white">#{c.numero}</span>
                    <span
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide',
                        c.estado === 'vencido'
                          ? 'bg-iarx-vermelho/20 text-iarx-vermelho-claro'
                          : 'bg-iarx-amarelo/20 text-iarx-amarelo',
                      )}
                    >
                      {c.prioridade}
                    </span>
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-slate-100">{c.cliente}</p>
                  <p className="mt-1 text-lg text-slate-400">{c.tipo}</p>
                  <p
                    className={cn(
                      'mt-3 text-xl font-bold',
                      c.estado === 'vencido' ? 'text-iarx-vermelho-claro' : 'text-iarx-amarelo',
                    )}
                  >
                    {rotuloEstadoRisco(c)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Item {(d?.emRisco.findIndex((x) => x.numero === c.numero) ?? 0) + 1} de{' '}
                    {d?.emRisco.length ?? 0}
                  </p>
                </div>
              )}
            />
          )
        case 'locacoes':
          return (
            <BlocoRotativo
              itens={d?.locacoesAlerta ?? []}
              intervalo={intervalo}
              vazio="Nenhuma locação vencendo nos próximos 7 dias."
              render={(l) => (
                <div className="flex h-full flex-col justify-center">
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl font-bold text-white">{l.cliente}</span>
                    <span className="rounded-full bg-iarx-azul-claro/20 px-3 py-1 text-xs font-bold uppercase tracking-wide text-iarx-azul-claro-claro">
                      {l.status}
                    </span>
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-iarx-amarelo">{l.equipamento}</p>
                  <p className="mt-1 text-lg text-slate-400">Devolução: {l.dataFim}</p>
                  <p
                    className={cn(
                      'mt-3 text-xl font-bold',
                      l.diasRestantes < 0 ? 'text-iarx-vermelho-claro' : 'text-iarx-amarelo',
                    )}
                  >
                    {rotuloLocacao(l)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Item {(d?.locacoesAlerta.findIndex((x) => x.cliente === l.cliente) ?? 0) + 1} de{' '}
                    {d?.locacoesAlerta.length ?? 0}
                  </p>
                </div>
              )}
            />
          )
        case 'avisos': {
          const listaAvisos = (painel?.avisos ?? '')
            .split('\n')
            .map((a) => a.trim())
            .filter(Boolean)
          if (listaAvisos.length === 0)
            return <p className="text-slate-500">Nenhum aviso cadastrado para este painel.</p>
          return (
            <BlocoRotativo
              itens={listaAvisos}
              intervalo={intervalo}
              vazio=""
              render={(a, i, t) => (
                <div className="flex h-full flex-col justify-center">
                  <p className="whitespace-pre-wrap break-words text-3xl font-semibold leading-snug text-white">
                    {a}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Aviso {i + 1} de {t}
                  </p>
                </div>
              )}
            />
          )
        }
        case 'financeiro': {
          const titulos = d?.titulosAbertos ?? []
          const totalValor = titulos.reduce((s, t) => s + (t.valor ?? 0), 0)
          const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
          return (
            <div className="h-full">
              <p className="mb-3 text-sm text-slate-400">
                <span className="font-bold text-white">{titulos.length}</span> título(s) em aberto ·{' '}
                <span className="font-bold text-iarx-amarelo">{fmtBRL.format(totalValor)}</span>
              </p>
              {titulos.length === 0 ? (
                <p className="text-slate-500">Nenhum título em aberto.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {titulos.slice(0, 6).map((t, i) => (
                    <div
                      key={`${t.descricao}-${i}`}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                    >
                      <p className="truncate text-sm font-semibold text-slate-100">{t.descricao}</p>
                      <p className="text-xs text-slate-400">
                        {t.tipo === 'pagar' ? 'A pagar' : 'A receber'} · {t.parte} · venc.{' '}
                        {t.vencimento}
                      </p>
                      <p className="text-sm font-bold tabular-nums text-iarx-amarelo">
                        {fmtBRL.format(t.valor)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        }
        case 'filiais': {
          const filiais = [...(d?.filiais ?? [])].sort((a, b) => a.slaPercentual - b.slaPercentual)
          return (
            <div className="h-full">
              <p className="mb-3 text-sm text-slate-400">
                SLA cumprido por filial (chamados encerrados no prazo) ·{' '}
                <span className="font-semibold text-slate-300">
                  <span className="text-iarx-verde">≥ 90%</span> ·{' '}
                  <span className="text-iarx-amarelo">70–89%</span> ·{' '}
                  <span className="text-iarx-vermelho-claro">&lt; 70%</span>
                </span>
              </p>
              {filiais.length === 0 ? (
                <p className="text-slate-500">Nenhuma filial cadastrada.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {filiais.slice(0, 9).map((f) => (
                    <div
                      key={f.nome}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-slate-100">{f.nome}</p>
                        <p
                          className={cn(
                            'shrink-0 text-3xl font-bold tabular-nums',
                            f.slaSemaforo === 'ok' && 'text-iarx-verde',
                            f.slaSemaforo === 'atencao' && 'text-iarx-amarelo',
                            f.slaSemaforo === 'critico' && 'text-iarx-vermelho-claro',
                          )}
                        >
                          {f.slaPercentual}
                          <span className="text-sm font-semibold">%</span>
                        </p>
                      </div>
                      <p className="text-xs text-slate-400">
                        {f.cidade} · {f.estado}
                      </p>
                      <p className="text-xs text-slate-300">
                        {f.chamadosAbertos} chamado(s) aberto(s) ·{' '}
                        <span className="font-semibold text-iarx-azul-claro-claro">{f.status}</span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        }
      }
    },
    [d, painel, intervalo],
  )

  if (erro) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0B1220] p-8 text-center">
        <BarrasIarx className="h-12 w-12" />
        <AlertTriangle className="h-10 w-10 text-iarx-vermelho-claro" aria-hidden />
        <h1 className="text-2xl font-bold text-white">Painel indisponível</h1>
        <p className="max-w-md text-slate-400">{erro}</p>
        <button
          onClick={() => {
            setCarregando(true)
            carregar()
          }}
          className="inline-flex items-center gap-2 rounded-md bg-iarx-amarelo px-4 py-2 text-sm font-bold text-iarx-azul-marinho transition-colors hover:bg-iarx-amarelo-claro focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iarx-amarelo"
        >
          <RefreshCw className="h-4 w-4" aria-hidden /> Tentar novamente
        </button>
      </div>
    )
  }

  if (carregando || !dados || !painel) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0B1220]">
        <BarrasIarx className="h-12 w-12 animate-pulse" />
        <p className="text-sm text-slate-400">Carregando painel de gestão à vista…</p>
      </div>
    )
  }

  return (
    <div
      className="flex min-h-dvh flex-col bg-[#0B1220] text-slate-100"
      style={{ colorScheme: 'dark' }}
    >
      {/* Cabeçalho: identidade IARX + relógio ao vivo + data por extenso */}
      <header className="flex items-center justify-between border-b border-white/10 px-8 py-4">
        <div className="flex items-center gap-3">
          <BarrasIarx className="h-10 w-10" />
          <div className="leading-tight">
            <p className="text-2xl font-bold tracking-tight text-white">IARX</p>
            <p className="text-xs font-medium text-slate-400">Service Desk · Gestão à Vista</p>
          </div>
          <div className="ml-6 border-l border-white/10 pl-6">
            <p className="text-3xl font-bold text-white">{painel.nome}</p>
            {painel.filial && <p className="text-sm text-slate-400">{painel.filial}</p>}
          </div>
        </div>
        <div className="text-right">
          <p
            className="text-5xl font-bold tabular-nums text-iarx-amarelo"
            role="timer"
            aria-live="off"
          >
            {fmtHora.format(agora)}
          </p>
          <p className="text-sm capitalize text-slate-400">{fmtDataExtenso.format(agora)}</p>
        </div>
      </header>

      {/* Grade de blocos ativos (ordem definida no gerenciador admin) */}
      <main
        className={cn(
          'grid min-h-0 flex-1 gap-4 p-4',
          blocosAtivos.length <= 2 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2',
        )}
        aria-live="polite"
      >
        {blocosAtivos.map((b) => (
          <section
            key={b}
            className="flex min-h-[240px] flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-5 shadow-lg"
            aria-label={ROTULO_BLOCO[b]}
          >
            <div className="mb-3 flex items-center gap-2">
              <RadioTower className="h-4 w-4 text-iarx-azul-claro-claro" aria-hidden />
              <h2 className="text-lg font-bold uppercase tracking-wide text-iarx-azul-claro-claro">
                {ROTULO_BLOCO[b]}
              </h2>
            </div>
            <div className="min-h-0 flex-1">{corpoBloco(b)}</div>
          </section>
        ))}
        {blocosAtivos.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center gap-3 py-20 text-center">
            <MonitorPlay className="h-12 w-12 text-slate-600" aria-hidden />
            <p className="text-slate-400">
              Este painel não tem blocos ativos. Configure-o em /admin/paineis-tv.
            </p>
          </div>
        )}
      </main>

      {painel.rodape && (
        <footer className="border-t border-white/10 px-8 py-2 text-center text-sm text-slate-400">
          {painel.rodape}
        </footer>
      )}
    </div>
  )
}
