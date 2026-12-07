// Bloco "Métricas de SLA" do dashboard (rota protegida, perfil admin).
// Mesma régua e fórmulas do slide da TV (hook paineis_tv.pb.js), calculadas
// no cliente a partir dos chamados do AppDataContext — que já chegam em tempo
// real (useRealtime na coleção chamados). Adaptação do slide ao tema claro do
// dashboard: percentual global grande com cor de semáforo, lista por tipo do
// pior para o melhor e cartões de apoio Em risco / Vencidos / Tempo médio.
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Clock, Gauge, Timer } from 'lucide-react'
import type { Chamado } from '@/data/mockData'
import { calcularMetricasSla, rotuloTempoMedioSla, type SemaforoSla } from '@/lib/sla'
import { cn } from '@/lib/utils'

/** Atualiza em risco/vencidos a cada minuto (dependem da hora atual). */
const MS_TICK = 60_000

/**
 * Cor do semáforo para TEXTO no modo dia.
 *
 * Regra do dono (07/12/2026): nada de amarelo como cor de texto sobre branco.
 * O amarelo puro (#E5C05B) dá 1,75:1 — ilegível. Estes tons são o mesmo matiz
 * escurecido até passar em contraste: mostarda 6,7:1, vermelho 7,3:1, verde 5,3:1.
 * O amarelo puro continua valendo como superfície grande (barra, faixa).
 */
const CLASSE_SEMAFORO: Record<SemaforoSla, string> = {
  ok: 'text-[#267A43]',
  atencao: 'text-[#725912]',
  critico: 'text-[#A81F22]',
}
const BORDA_SEMAFORO: Record<SemaforoSla, string> = {
  ok: 'border-t-[#3FA45B]',
  atencao: 'border-t-[#E5C05B]',
  critico: 'border-t-[#D42B2E]',
}

export function BlocoMetricasSla({ chamados }: { chamados: Chamado[] }) {
  // Relógio interno só para os contadores de risco acompanharem o tempo.
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), MS_TICK)
    return () => window.clearInterval(t)
  }, [])

  const m = useMemo(() => calcularMetricasSla(chamados, agora), [chamados, agora])

  return (
    <section aria-label="Métricas de SLA" className="space-y-4">
      <div className="flex items-center gap-2">
        <Gauge className="w-5 h-5 text-slate-500" aria-hidden />
        <h2 className="text-base sm:text-lg font-bold text-slate-900">Métricas de SLA</h2>
        <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
          Mesma régua do Painel TV
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Destaque: % global de SLA cumprido */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            SLA cumprido global
          </p>
          <p
            className={cn(
              'mt-2 text-6xl font-bold leading-none tabular-nums',
              CLASSE_SEMAFORO[m.semaforo],
            )}
          >
            {m.slaPercentual}
            <span className="text-2xl font-semibold">%</span>
          </p>
          <p className="mt-3 text-sm text-slate-500">
            {m.encerradosNoPrazo} de {m.totalEncerrados} chamado(s) encerrado(s) no prazo
            {m.totalEncerrados === 0 && ' — ainda sem histórico de encerrados'}
          </p>
          <p className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-400">
            Semáforo: <span className="font-semibold text-[#267A43]">≥ 90%</span> ·{' '}
            <span className="font-semibold text-[#725912]">70–89%</span> ·{' '}
            <span className="font-semibold text-[#A81F22]">&lt; 70%</span>
          </p>
        </div>

        {/* Cartões de apoio: em risco, vencidos e tempo médio */}
        <div className="lg:col-span-3 grid grid-cols-1 gap-4 sm:gap-6">
          <CartaoApoio
            rotulo="Em risco"
            valor={String(m.emRisco)}
            descricao="abertos com menos de 20% do SLA restante"
            corClasse={m.emRisco > 0 ? 'text-[#725912]' : 'text-[#267A43]'}
            bordaClasse={m.emRisco > 0 ? 'border-t-[#E5C05B]' : 'border-t-[#3FA45B]'}
            icone={<AlertTriangle className="w-4 h-4" aria-hidden />}
          />
          <CartaoApoio
            rotulo="Vencidos"
            valor={String(m.vencidos)}
            descricao="abertos com prazo estourado"
            corClasse={m.vencidos > 0 ? 'text-[#A81F22]' : 'text-[#267A43]'}
            bordaClasse={m.vencidos > 0 ? 'border-t-[#D42B2E]' : 'border-t-[#3FA45B]'}
            icone={<Clock className="w-4 h-4" aria-hidden />}
          />
          <CartaoApoio
            rotulo="Tempo médio de resolução"
            valor={rotuloTempoMedioSla(m.tempoMedioResolucaoMin)}
            descricao={
              m.tempoMedioResolucaoMin == null
                ? 'sem histórico de encerrados'
                : 'abertura → resolução'
            }
            corClasse="text-blue-600"
            bordaClasse="border-t-blue-500"
            icone={<Timer className="w-4 h-4" aria-hidden />}
          />
        </div>

        {/* SLA por tipo de chamado (pior → melhor) */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            SLA por tipo de chamado
          </p>
          {m.porTipo.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Nenhum chamado encerrado ainda — o SLA por tipo aparece aqui conforme os atendimentos
              forem encerrados.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {m.porTipo.slice(0, 8).map((t) => (
                <li
                  key={t.tipo}
                  className="rounded-lg border border-slate-200 border-l-4 bg-slate-50/60 px-3.5 py-2.5"
                  style={{ borderLeftColor: COR_SLA[t.slaSemaforo] }}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold text-slate-800 truncate">{t.tipo}</span>
                    <span
                      className={cn(
                        'text-xl font-bold tabular-nums',
                        CLASSE_SEMAFORO[t.slaSemaforo],
                      )}
                    >
                      {t.slaPercentual}
                      <span className="text-xs font-semibold">%</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${t.slaPercentual}%`,
                        backgroundColor: COR_SLA[t.slaSemaforo],
                      }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {t.slaNoPrazo}/{t.slaTotal} no prazo
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

/** Hex da paleta IARX por estado do semáforo (barra/borda da lista por tipo). */
const COR_SLA: Record<SemaforoSla, string> = {
  ok: '#3FA45B',
  atencao: '#E5C05B',
  critico: '#E8696B',
}

function CartaoApoio({
  rotulo,
  valor,
  descricao,
  corClasse,
  bordaClasse,
  icone,
}: {
  rotulo: string
  valor: string
  descricao: string
  corClasse: string
  bordaClasse: string
  icone: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'bg-white rounded-xl border border-slate-200 border-t-4 shadow-sm p-4 sm:p-5',
        bordaClasse,
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {icone}
        {rotulo}
      </div>
      <p className={cn('mt-1.5 text-3xl font-bold tabular-nums leading-none', corClasse)}>
        {valor}
      </p>
      <p className="mt-1.5 text-[11px] text-slate-400">{descricao}</p>
    </div>
  )
}
