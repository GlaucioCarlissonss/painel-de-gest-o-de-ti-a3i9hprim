// Tratamento de erro de gravação: quando uma chamada ao PocketBase falha com
// 401 (token expirado/sessão caída), a sessão local é limpa. O AuthContext
// escuta pb.authStore.onChange, reage ao clear, mostra o aviso de sessão
// expirada e devolve o usuário para o login — nada é informado como salvo.
import { ClientResponseError } from 'pocketbase'
import pb from '@/lib/pocketbase/client'

/** True quando o erro é 401 — sessão inexistente ou expirada. */
export function isSessaoExpirada(e: unknown): boolean {
  return e instanceof ClientResponseError && e.status === 401
}

/**
 * Se a gravação falhou por sessão expirada (401), limpa o authStore do
 * PocketBase e retorna true — o chamador NÃO mostra toast genérico de falha,
 * porque o AuthContext já avisa "Sessão expirada — entre novamente".
 */
export function limparSessaoExpirada(e: unknown): boolean {
  if (!isSessaoExpirada(e)) return false
  pb.authStore.clear()
  return true
}
