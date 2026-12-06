// Serviço do módulo Alertas de SLA via WhatsApp — fala com as rotas admin do
// pb_hooks (alertas_sla.pb.js): /backend/v1/alertas-sla/config (GET/PUT) e /teste.
// Coleções alertas_sla_config/alertas_sla_log não têm regras públicas.
import pb from '@/lib/pocketbase/client'

export type TipoAlerta = 'risco' | 'vencido'

export interface ConfigAlertas {
  ativo: boolean
  destinatarios: string[]
  tipos: TipoAlerta[]
  enviarTecnicos: boolean
  /** Notifica o WhatsApp do cliente quando o SLA do chamado dele vence (opt-in). */
  notificarCliente: boolean
  /** Janela opcional "HH:MM-HH:MM" (America/Sao_Paulo). Vazio = sempre envia. */
  horario: string
}

export interface EnvioAlerta {
  id: string
  quandoISO: string
  chamadoNumero: string
  cliente: string
  tipo: string
  destinatario: string
  mensagem: string
  enviado: boolean
  erro: string
}

export interface RespostaConfig {
  config: ConfigAlertas
  segredosConfigurados: boolean
  instancia: string
  envios: EnvioAlerta[]
}

export function carregarConfigAlertas(): Promise<RespostaConfig> {
  return pb.send('/backend/v1/alertas-sla/config', { method: 'GET' }) as Promise<RespostaConfig>
}

export function salvarConfigAlertas(config: ConfigAlertas): Promise<{ ok: boolean }> {
  return pb.send('/backend/v1/alertas-sla/config', {
    method: 'PUT',
    body: JSON.stringify(config),
    headers: { 'Content-Type': 'application/json' },
  }) as Promise<{ ok: boolean }>
}

export function enviarTesteAlerta(
  numero: string,
): Promise<{ ok: boolean; erro?: string; mensagem?: string }> {
  return pb.send('/backend/v1/alertas-sla/teste', {
    method: 'POST',
    body: JSON.stringify({ numero }),
    headers: { 'Content-Type': 'application/json' },
  }) as Promise<{ ok: boolean; erro?: string; mensagem?: string }>
}

/** Normaliza e valida um número E.164 cru (só dígitos, 10–15). */
export function normalizarE164(entrada: string): string | null {
  const n = entrada.replace(/[^0-9]/g, '')
  return n.length >= 10 && n.length <= 15 ? n : null
}
