// Fase 3: o AppDataContext precisa do papel do usuário logado (autoria da
// timeline) — resolvido aqui para não circular dependência entre contexts.
import { useAuth } from '@/state/AuthContext'
import { Perfil } from '@/lib/papeis'

export function usePapelAtual(): Perfil | null {
  const { usuario } = useAuth()
  return usuario?.perfil ?? null
}

/** Nome do vínculo do usuário logado (timeline, "Minha Fila", portal). */
export function useAutorLogado(): string {
  const { usuario } = useAuth()
  return usuario?.nomeVinculo || usuario?.nome || 'Usuário'
}
