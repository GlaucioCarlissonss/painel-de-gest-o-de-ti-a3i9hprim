// Painel de Gestão à Vista (Painel TV) — tela pública /tv, sem login.
// Formato carrossel do BI do Bitrix24: cada bloco ativo ocupa a TELA INTEIRA
// (um slide por vez), com transição suave, barra de progresso com o tempo
// configurado por slide no gerenciador admin, relógio ao vivo e refresh dos
// dados a cada 45s sem recarregar. Os dados vêm SEMPRE da rota pública por
// token GET /backend/v1/paineis-tv/exibir/{token} — nada de useAppData aqui.
// Compatibilidade: painéis antigos sem "slides" usam "blocos" + intervalo
// global como padrão (o serviço já normaliza).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  MonitorPlay,
  RadioTower,
  AlertTriangle,
  RefreshCw,
  ChevronUp,
  ChevronDown,
} from 'lucide-react'
import { BarrasIarx, IARX } from '@/components/LogoIarx'
import {
  corFundoDe,
  corPrimariaDe,
  exibirPainel,
  ROTULO_BLOCO,
  type ExibicaoTv,
  type BlocoTv,
  type ChamadoRisco,
  type LocacaoAlerta,
  type MetricasSlaTv,
} from '@/services/paineisTv'
import { corLegivelSobreFundo, hexParaRgba } from '@/lib/tvCores'
import { cn } from '@/lib/utils'

/** Token especial aceito pelo hook: devolve o primeiro painel ativo. */
const TOKEN_PADRAO = 'padrao'
/** Intervalo de re-busca dos dados (mantém a TV fresca sem recarregar a página). */
const MS_REBUSCA = 45_000
/** Tempo de exibição padrão de um slide, quando nem o slide nem o painel definem. */
const TEMPO_PADRAO_SLIDE = 15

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

/** Tempo médio de resolução em texto legível (min → h). */
function rotuloTempoMedio(min: number | null | undefined): string {
  if (min == null) return '—'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const resto = min % 60
  return resto ? `${h}h ${resto}min` : `${h}h`
}

/** Contador grande com rótulo (slide "Chamados por status"). */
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
  const [indice, setIndice] = useState(0)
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
  // Logo personalizada do painel (URL /api/files/...); null = identidade IARX.
  const logoUrl = useMemo(() => {
    const bruto = painel?.logoUrl
    if (!bruto) return null
    return bruto.startsWith('http') ? bruto : `${window.location.origin}${bruto}`
  }, [painel])
  // Acentos em corPrimaria apenas quando o painel tem cor personalizada.
  const usaPersonalizado = !!painel?.corPrimaria || !!painel?.corFundo
  const primariaLegivel = corLegivelSobreFundo(corPrimariaDe(painel), corFundoDe(painel))
  // Slides ativos na ordem definida no gerenciador (normalizados no serviço:
  // painéis antigos viram um slide por bloco salvo, com o intervalo global).
  const slides = useMemo(() => painel?.slides ?? [], [painel])
  const slideAtual = slides[indice]

  const tempoDoSlide = (bloco: BlocoTv): number => {
    const s = painel?.slides.find((x) => x.bloco === bloco)
    return s?.tempoSegundos && s.tempoSegundos >= 5 ? s.tempoSegundos : TEMPO_PADRAO_SLIDE
  }

  const tempoSlideAtual = slideAtual ? tempoDoSlide(slideAtual.bloco) : TEMPO_PADRAO_SLIDE

  // Avança o carrossel no tempo do slide atual (cada slide com o seu tempo).
  useEffect(() => {
    if (slides.length <= 1) return
    const t = window.setTimeout(
      () => {
        setIndice((i) => {
          if (i >= slides.length - 1) return 0
          return i + 1
        })
      },
      Math.max(tempoSlideAtual, 5) * 1000,
    )
    return () => window.clearTimeout(t)
  }, [indice, slides.length, tempoSlideAtual])

  // Mantém o índice válido se a configuração mudar (ex.: refresh de dados).
  useEffect(() => {
    if (indice >= slides.length) setIndice(0)
  }, [indice, slides.length])

  const d = dados?.dados

  const corpoBloco = useCallback(
    (bloco: BlocoTv) => {
      // Sem personalização de cor: mantém as classes de cor IARX originais.
      // Com personalização: acentos usam corPrimaria/corFundo do painel.
      const usaPersonalizado = !!painel?.corPrimaria || !!painel?.corFundo
      const primariaLegivel = corLegivelSobreFundo(corPrimariaDe(painel), corFundoDe(painel))
      switch (bloco) {
        case 'atendimento': {
          const entradas = Object.entries(d?.contagensPorStatus ?? {}).filter(([, v]) => v > 0)
          const total = entradas.reduce((s, [, v]) => s + v, 0)
          return (
            <div className="h-full">
              <p className="mb-3 text-lg text-slate-400">
                Total de <span className="font-bold text-white">{total}</span> chamado(s) na fila
              </p>
              {entradas.length === 0 ? (
                <p className="text-slate-500">Nenhum chamado aberto no momento. 🎉</p>
              ) : (
                <div className="flex flex-wrap gap-4">
                  {entradas.map(([st, v]) => (
                    <CartaoContagem
                      key={st}
                      rotulo={st}
                      valor={v}
                      cor={
                        usaPersonalizado && (st === 'Em Atendimento' || !CORES_STATUS[st])
                          ? primariaLegivel
                          : (CORES_STATUS[st] ?? IARX.azulClaro)
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          )
        }
        case 'sla': {
          const emRisco = d?.emRisco ?? []
          return (
            <div className="flex h-full flex-col">
              <div className="min-h-0 flex-1">
                {emRisco.length === 0 ? (
                  <div className="flex h-full items-center text-slate-500">
                    Nenhum chamado em risco de SLA. Tudo dentro do prazo! ✔
                  </div>
                ) : (
                  <div className="grid h-full grid-cols-1 content-start gap-3 md:grid-cols-2">
                    {emRisco.slice(0, 6).map((c) => (
                      <div
                        key={c.numero}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                      >
                        <div className="flex items-baseline gap-3">
                          <span className="text-3xl font-bold tabular-nums text-white">
                            #{c.numero}
                          </span>
                          <span
                            className="rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wide"
                            style={{
                              backgroundColor: hexParaRgba(
                                c.estado === 'vencido' ? IARX.vermelho : primariaLegivel,
                                0.2,
                              ),
                              color: c.estado === 'vencido' ? '#FCA5A5' : primariaLegivel,
                            }}
                          >
                            {c.prioridade}
                          </span>
                        </div>
                        <p className="mt-1 text-xl font-semibold text-slate-100">{c.cliente}</p>
                        <p className="text-base text-slate-400">{c.tipo}</p>
                        <p
                          className={cn(
                            'mt-1 text-lg font-bold',
                            c.estado === 'vencido' && 'text-iarx-vermelho-claro',
                          )}
                          style={{
                            color: c.estado === 'vencido' ? undefined : primariaLegivel,
                          }}
                        >
                          {rotuloEstadoRisco(c)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        }
        case 'locacoes': {
          const locacoes = d?.locacoesAlerta ?? []
          return (
            <div className="flex h-full flex-col">
              <div className="min-h-0 flex-1">
                {locacoes.length === 0 ? (
                  <div className="flex h-full items-center text-slate-500">
                    Nenhuma locação vencendo nos próximos 7 dias.
                  </div>
                ) : (
                  <div className="grid h-full grid-cols-1 content-start gap-3 md:grid-cols-2">
                    {locacoes.slice(0, 6).map((l) => (
                      <div
                        key={`${l.cliente}-${l.equipamento}`}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                      >
                        <div className="flex items-baseline gap-3">
                          <span className="text-2xl font-bold text-white">{l.cliente}</span>
                          <span
                            className="rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wide"
                            style={
                              usaPersonalizado
                                ? {
                                    backgroundColor: hexParaRgba(primariaLegivel, 0.2),
                                    color: primariaLegivel,
                                  }
                                : undefined
                            }
                          >
                            {l.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xl font-semibold text-iarx-amarelo">
                          {l.equipamento}
                        </p>
                        <p className="text-base text-slate-400">Devolução: {l.dataFim}</p>
                        <p
                          className={cn(
                            'mt-1 text-lg font-bold',
                            l.diasRestantes < 0 ? 'text-iarx-vermelho-claro' : 'text-iarx-amarelo',
                          )}
                        >
                          {rotuloLocacao(l)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        }
        case 'avisos': {
          const listaAvisos = (painel?.avisos ?? '')
            .split('\n')
            .map((a) => a.trim())
            .filter(Boolean)
          return (
            <div className="flex h-full flex-col justify-center gap-6">
              {listaAvisos.length === 0 && (
                <p className="text-slate-500">Nenhum aviso cadastrado para este painel.</p>
              )}
              {listaAvisos.map((a, i) => (
                <p
                  key={i}
                  className="whitespace-pre-wrap break-words text-4xl font-semibold leading-snug text-white"
                >
                  {a}
                </p>
              ))}
            </div>
          )
        }
        case 'financeiro': {
          const titulos = d?.titulosAbertos ?? []
          const totalValor = titulos.reduce((s, t) => s + (t.valor ?? 0), 0)
          const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
          return (
            <div className="h-full">
              <p className="mb-3 text-lg text-slate-400">
                <span className="font-bold text-white">{titulos.length}</span> título(s) em aberto ·{' '}
                <span
                  className="font-bold"
                  style={{ color: usaPersonalizado ? primariaLegivel : undefined }}
                >
                  {fmtBRL.format(totalValor)}
                </span>
              </p>
              {titulos.length === 0 ? (
                <p className="text-slate-500">Nenhum título em aberto.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {titulos.slice(0, 9).map((t, i) => (
                    <div
                      key={`${t.descricao}-${i}`}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3"
                    >
                      <p className="truncate text-base font-semibold text-slate-100">
                        {t.descricao}
                      </p>
                      <p className="text-sm text-slate-400">
                        {t.tipo === 'pagar' ? 'A pagar' : 'A receber'} · {t.parte} · venc.{' '}
                        {t.vencimento}
                      </p>
                      <p
                        className={cn(
                          'text-lg font-bold tabular-nums',
                          !usaPersonalizado && 'text-iarx-amarelo',
                        )}
                        style={{ color: usaPersonalizado ? primariaLegivel : undefined }}
                      >
                        {fmtBRL.format(t.valor)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        }
        case 'metricas_sla': {
          const m: MetricasSlaTv | undefined = d?.metricasSla
          if (!m) {
            return (
              <div className="flex h-full items-center text-slate-500">
                Métricas de SLA indisponíveis (backend antigo — atualize a versão do servidor).
              </div>
            )
          }
          const temCor = usaPersonalizado
          const corOk = temCor ? primariaLegivel : undefined
          const corCard = (semaforo: string) =>
            semaforo === 'critico'
              ? '#F87171'
              : semaforo === 'atencao'
                ? '#FBBF24'
                : (corOk ?? '#34D399')
          return (
            <div className="flex h-full flex-col gap-4">
              {/* Destaque principal: % de SLA cumprido global */}
              <div
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center"
                style={{ borderTop: `4px solid ${corCard(m.semaforo)}` }}
              >
                <p
                  className="text-7xl font-bold leading-none tabular-nums"
                  style={{ color: corCard(m.semaforo) }}
                >
                  {m.slaPercentual}
                  <span className="text-3xl font-semibold">%</span>
                </p>
                <p className="mt-2 text-lg font-semibold text-slate-300">SLA cumprido global</p>
                <p className="text-sm text-slate-400">
                  {m.encerradosNoPrazo} de {m.totalEncerrados} chamado(s) encerrado(s) no prazo
                  {m.totalEncerrados === 0 && ' — ainda sem histórico de encerrados'}
                </p>
              </div>
              {/* Cartões de apoio: risco, vencidos e tempo médio */}
              <div className="flex flex-wrap gap-4">
                <CartaoContagem
                  rotulo="Em risco"
                  valor={m.emRisco}
                  cor={m.emRisco > 0 ? '#FBBF24' : (corOk ?? '#34D399')}
                />
                <CartaoContagem
                  rotulo="Vencidos"
                  valor={m.vencidos}
                  cor={m.vencidos > 0 ? '#F87171' : (corOk ?? '#34D399')}
                />
                <div className="flex-1">
                  <CartaoContagem
                    rotulo="Tempo médio de resolução"
                    valor={m.tempoMedioResolucaoMin ?? 0}
                    cor={temCor ? primariaLegivel : IARX.azulClaro}
                  />
                  <p className="mt-1 text-center text-sm text-slate-300">
                    {rotuloTempoMedio(m.tempoMedioResolucaoMin)}
                  </p>
                </div>
              </div>
              {/* SLA por tipo de chamado (aditivo — backend antigo não traz e
                  o slide mostra só o global). Pior para o melhor. */}
              {m.porTipo && m.porTipo.length > 0 && (
                <div className="min-h-0 flex-1">
                  <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
                    SLA por tipo de chamado
                  </p>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    {m.porTipo.slice(0, 12).map((t) => {
                      const corTipo =
                        t.slaSemaforo === 'critico'
                          ? '#F87171'
                          : t.slaSemaforo === 'atencao'
                            ? '#FBBF24'
                            : corCard('ok')
                      return (
                        <div
                          key={t.tipo}
                          className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                          style={{ borderLeft: `3px solid ${corTipo}` }}
                        >
                          <p className="truncate text-sm font-semibold text-slate-200">{t.tipo}</p>
                          <div className="mt-1 flex items-baseline justify-between gap-2">
                            <p
                              className="text-2xl font-bold tabular-nums"
                              style={{ color: corTipo }}
                            >
                              {t.slaPercentual}
                              <span className="text-xs font-semibold">%</span>
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {t.slaNoPrazo}/{t.slaTotal} no prazo
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              <p className="text-sm text-slate-400">
                Semáforo: <span className="font-semibold text-iarx-verde">≥ 90%</span> ·{' '}
                <span className="font-semibold text-iarx-amarelo">70–89%</span> ·{' '}
                <span className="font-semibold text-iarx-vermelho-claro">&lt; 70%</span>
              </p>
            </div>
          )
        }
        case 'filiais': {
          const filiais = [...(d?.filiais ?? [])].sort((a, b) => a.slaPercentual - b.slaPercentual)
          return (
            <div className="h-full">
              <p className="mb-3 text-lg text-slate-400">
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
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {filiais.slice(0, 9).map((f) => (
                    <div
                      key={f.nome}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-base font-semibold text-slate-100">{f.nome}</p>
                        <p
                          className={cn(
                            'shrink-0 text-4xl font-bold tabular-nums',
                            f.slaSemaforo === 'ok' && 'text-iarx-verde',
                            f.slaSemaforo === 'atencao' && 'text-iarx-amarelo',
                            f.slaSemaforo === 'critico' && 'text-iarx-vermelho-claro',
                            usaPersonalizado &&
                              f.slaSemaforo !== 'critico' &&
                              !f.slaSemaforo &&
                              'text-slate-200',
                          )}
                          style={
                            usaPersonalizado && f.slaSemaforo === 'ok'
                              ? { color: primariaLegivel }
                              : undefined
                          }
                        >
                          {f.slaPercentual}
                          <span className="text-sm font-semibold">%</span>
                        </p>
                      </div>
                      <p className="text-sm text-slate-400">
                        {f.cidade} · {f.estado}
                      </p>
                      <p className="text-sm text-slate-300">
                        {f.chamadosAbertos} chamado(s) aberto(s) ·{' '}
                        <span
                          className={cn(
                            'font-semibold',
                            !usaPersonalizado && 'text-iarx-azul-claro-claro',
                          )}
                          style={{ color: usaPersonalizado ? primariaLegivel : undefined }}
                        >
                          {f.status}
                        </span>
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
    [d, painel],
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
      className="flex h-dvh flex-col text-slate-100"
      style={{
        backgroundColor: corFundoDe(painel),
        colorScheme: 'dark',
      }}
    >
      {/* Cabeçalho: logo do painel (fallback IARX) + relógio vivo + data */}
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-8 py-4">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={`Logo ${painel.nome}`}
              width={40}
              height={40}
              className="h-10 w-auto max-w-[220px] object-contain"
            />
          ) : (
            <>
              <BarrasIarx className="h-10 w-10" />
              <div className="leading-tight">
                <p className="text-2xl font-bold tracking-tight text-white">IARX</p>
                <p className="text-xs font-medium text-slate-400">
                  Service Desk S&A · Gestão à Vista
                </p>
              </div>
            </>
          )}
          <div className={cn('border-l border-white/10 pl-6', !logoUrl && 'ml-6')}>
            <p className="text-3xl font-bold text-white">{painel.nome}</p>
            {painel.filial && <p className="text-sm text-slate-400">{painel.filial}</p>}
          </div>
        </div>
        <div className="text-right">
          <p
            className={cn(
              'text-5xl font-bold tabular-nums',
              !usaPersonalizado && 'text-iarx-amarelo',
            )}
            style={{ color: usaPersonalizado ? primariaLegivel : undefined }}
            role="timer"
            aria-live="off"
          >
            {fmtHora.format(agora)}
          </p>
          <p className="text-sm capitalize text-slate-400">{fmtDataExtenso.format(agora)}</p>
        </div>
      </header>

      {/* Slide atual em TELA CHEIA (formato carrossel do BI do Bitrix) */}
      <main className="relative min-h-0 flex-1" aria-live="polite">
        {slides.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <MonitorPlay className="h-12 w-12 text-slate-600" aria-hidden />
            <p className="text-slate-400">
              Este painel não tem slides ativos. Configure-o em /admin/paineis-tv.
            </p>
          </div>
        ) : (
          <section
            key={`${slideAtual!.bloco}-${indice}`}
            className="animate-tv-slide flex h-full flex-col p-6"
            aria-label={ROTULO_BLOCO[slideAtual!.bloco]}
          >
            <div className="mb-4 flex items-center gap-2">
              <RadioTower className="h-6 w-6" style={{ color: primariaLegivel }} aria-hidden />
              <h2
                className="text-2xl font-bold uppercase tracking-wide"
                style={{ color: primariaLegivel }}
              >
                {ROTULO_BLOCO[slideAtual!.bloco]}
              </h2>
            </div>
            <div className="min-h-0 flex-1">{corpoBloco(slideAtual!.bloco)}</div>
          </section>
        )}

        {/* Setas de navegação manual (opcional, discretas; a TV também autoavança) */}
        {slides.length > 1 && (
          <div className="absolute inset-y-0 right-3 flex flex-col items-center justify-center gap-2 opacity-40 transition-opacity hover:opacity-100">
            <button
              type="button"
              aria-label="Slide anterior"
              onClick={() => setIndice((i) => (i - 1 + slides.length) % slides.length)}
              className="rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-iarx-amarelo"
            >
              <ChevronUp className="h-5 w-5" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Próximo slide"
              onClick={() => setIndice((i) => (i + 1) % slides.length)}
              className="rounded-full border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-iarx-amarelo"
            >
              <ChevronDown className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}
      </main>

      {/* Barra de progresso do slide atual + pontos de posição do carrossel */}
      {slides.length > 0 && (
        <div className="shrink-0 border-t border-white/10 px-8 py-3">
          <div className="mx-auto flex max-w-6xl items-center gap-4">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                key={`${indice}-${tempoSlideAtual}`}
                className={cn('h-full rounded-full', !usaPersonalizado && 'bg-iarx-amarelo')}
                style={{
                  backgroundColor: usaPersonalizado ? primariaLegivel : undefined,
                  animation: `tv-progress ${tempoSlideAtual}s linear forwards`,
                }}
              />
            </div>
            <div className="flex shrink-0 items-center gap-1.5" role="tablist" aria-label="Slides">
              {slides.map((s, i) => (
                <button
                  key={s.bloco}
                  type="button"
                  role="tab"
                  aria-selected={i === indice}
                  aria-label={`Ir para slide ${ROTULO_BLOCO[s.bloco]}`}
                  onClick={() => setIndice(i)}
                  className={cn(
                    'h-2.5 rounded-full transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-iarx-amarelo',
                    i === indice ? 'w-6' : 'w-2.5 bg-white/20 hover:bg-white/40',
                  )}
                  style={i === indice ? { backgroundColor: primariaLegivel } : undefined}
                />
              ))}
            </div>
            <p className="shrink-0 text-xs tabular-nums text-slate-500">
              {indice + 1}/{slides.length} · {tempoSlideAtual}s
            </p>
          </div>
        </div>
      )}

      {painel.rodape && (
        <footer className="shrink-0 border-t border-white/10 px-8 py-2 text-center text-sm text-slate-400">
          {painel.rodape}
        </footer>
      )}
    </div>
  )
}
