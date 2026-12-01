// "Hoje" real do app. Substitui a antiga constante HOJE_MOCK (data fixa de
// junho/2025): SLA, vencimentos, "tempo decorrido" e alertas de 7 dias agora
// usam a data corrente. Centralizado aqui para todo o app consultar o mesmo
// relógio (e para facilitar um futuro mock em testes).
export const hoje = (): Date => new Date()

export const MS_DIA = 86_400_000

/** Dias entre hoje e uma data (positivo = futuro, negativo = vencida). */
export const diasDeHoje = (data: Date): number =>
  Math.round((data.getTime() - hoje().getTime()) / MS_DIA)
