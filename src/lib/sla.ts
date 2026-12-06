// Cálculo das métricas de SLA no frontend — replica EXATAMENTE as fórmulas do
// hook pocketbase/hooks/paineis_tv.pb.js (rota pública /exibir, campo
// "metricasSla"), para que o dashboard e a TV exibam os mesmos números:
//  - Encerrado = status "Resolvido" ou "Fechado". No prazo quando existe
//    prazoISO e o último evento de resolução/fechamento datado na timeline é
//    anterior ao prazo; sem evento datado, considera cumprido.
//  - Régua do semáforo (mesma do bloco Filiais): >=90 ok, 70–89 atencao,
//    <70 critico; 0 encerrados → 100% e "ok".
//  - Em risco = abertos com menos de 20% do SLA restante (janela mínima 2h);
//    vencidos = abertos com prazo estourado.
//  - Tempo médio de resolução = média (resolvido − abertura) dos encerrados
//    com evento datado na timeline; null quando não há histórico.
import type { Chamado } from '@/data/mockData'

export type SemaforoSla = 'ok' | 'atencao' | 'critico'

export interface SlaPorTipo {
  tipo: string
  slaPercentual: number
  slaTotal: number
  slaNoPrazo: number
  slaSemaforo: SemaforoSla
}

export interface MetricasSla {
  /** Chamados encerrados considerados no cálculo do SLA global. */
  totalEncerrados: number
  /** Desses, quantos foram resolvidos/fechados dentro do prazo. */
  encerradosNoPrazo: number
  /** % cumprido global (100 quando não há encerrados ainda). */
  slaPercentual: number
  semaforo: SemaforoSla
  /** Chamados abertos vencidos ou dentro da janela de risco (20% do SLA). */
  emRisco: number
  /** Chamados abertos com prazo estourado. */
  vencidos: number
  /** Média (resolvido − abertura) dos encerrados datados, em minutos; null se nada. */
  tempoMedioResolucaoMin: number | null
  /** SLA por tipo, ordenado do pior para o melhor. */
  porTipo: SlaPorTipo[]
}

/** Régua do semáforo — idêntica à do hook (0 chamados conta como ok). */
export function semaforoSlaDe(total: number, percentual: number): SemaforoSla {
  if (total === 0) return 'ok'
  if (percentual >= 90) return 'ok'
  return percentual >= 70 ? 'atencao' : 'critico'
}

/** Último evento de resolução/fechamento datado da timeline (ms) ou 0. */
function resolvidoMsDe(chamado: Chamado): number {
  for (let i = chamado.timeline.length - 1; i >= 0; i--) {
    const ev = chamado.timeline[i]
    if (ev && (ev.tipo === 'resolucao' || ev.tipo === 'fechamento') && ev.dataHora) {
      const ms = new Date(ev.dataHora).getTime()
      if (!Number.isNaN(ms)) return ms
    }
  }
  return 0
}

/** Tempo médio de resolução em texto legível (min → h); "—" sem histórico. */
export function rotuloTempoMedioSla(min: number | null | undefined): string {
  if (min == null) return '—'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const resto = min % 60
  return resto ? `${h}h ${resto}min` : `${h}h`
}

/** Calcula as métricas consolidadas de SLA a partir dos chamados do banco. */
export function calcularMetricasSla(chamados: Chamado[], agora: Date = new Date()): MetricasSla {
  let totalEncerrados = 0
  let encerradosNoPrazo = 0
  let emRisco = 0
  let vencidos = 0
  let somaTempoResolucaoMs = 0
  let qtdTempoResolucao = 0
  const acumuladorPorTipo: Record<string, { total: number; noPrazo: number }> = {}

  for (const c of chamados) {
    if (c.status === 'Resolvido' || c.status === 'Fechado') {
      const prazoMs = c.prazoISO ? new Date(c.prazoISO).getTime() : 0
      const prazoValido = !Number.isNaN(prazoMs) ? prazoMs : 0
      const resolvidoMs = resolvidoMsDe(c)
      // Mesma regra do hook: sem prazo válido ou sem evento datado → cumprido.
      const noPrazo = prazoValido > 0 && (resolvidoMs === 0 || resolvidoMs <= prazoValido)
      totalEncerrados++
      if (noPrazo) encerradosNoPrazo++
      const aberturaMs = c.aberturaISO ? new Date(c.aberturaISO).getTime() : 0
      if (aberturaMs > 0 && resolvidoMs > 0 && resolvidoMs >= aberturaMs) {
        somaTempoResolucaoMs += resolvidoMs - aberturaMs
        qtdTempoResolucao++
      }
      const tipo = c.tipo || 'Sem tipo'
      if (!acumuladorPorTipo[tipo]) acumuladorPorTipo[tipo] = { total: 0, noPrazo: 0 }
      acumuladorPorTipo[tipo].total++
      if (noPrazo) acumuladorPorTipo[tipo].noPrazo++
    } else {
      const restante = c.prazoISO ? new Date(c.prazoISO).getTime() - agora.getTime() : 0
      const janela = Math.max(c.slaHoras * 0.2, 2) * 3600_000
      if (restante <= 0) vencidos++
      if (restante <= 0 || restante <= janela) emRisco++
    }
  }

  const slaPercentual =
    totalEncerrados > 0 ? Math.round((encerradosNoPrazo / totalEncerrados) * 100) : 100

  const porTipo: SlaPorTipo[] = Object.keys(acumuladorPorTipo)
    .map((tipo) => {
      const { total, noPrazo } = acumuladorPorTipo[tipo]
      const percentual = total > 0 ? Math.round((noPrazo / total) * 100) : 100
      return {
        tipo,
        slaPercentual: percentual,
        slaTotal: total,
        slaNoPrazo: noPrazo,
        slaSemaforo: semaforoSlaDe(total, percentual),
      }
    })
    .sort((a, b) => a.slaPercentual - b.slaPercentual)

  return {
    totalEncerrados,
    encerradosNoPrazo,
    slaPercentual,
    semaforo: semaforoSlaDe(totalEncerrados, slaPercentual),
    emRisco,
    vencidos,
    tempoMedioResolucaoMin:
      qtdTempoResolucao > 0 ? Math.round(somaTempoResolucaoMs / qtdTempoResolucao / 60_000) : null,
    porTipo,
  }
}
