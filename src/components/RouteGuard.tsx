// Controle de rotas por perfil (Fase 3): exige login exceto nas rotas
// públicas; rota proibida para o perfil redireciona para a home dele.
import { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/state/AuthContext'
import { HOME_POR_PERFIL, ROTAS_POR_PERFIL, podeAcessar } from '@/lib/papeis'

export function ExigirLogin({ children }: { children: ReactNode }) {
  const { usuario, verificando } = useAuth()
  const location = useLocation()
  if (verificando) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50" role="status">
        <Loader2 className="w-6 h-6 text-blue-600 animate-spin" aria-hidden />
        <span className="sr-only">Carregando…</span>
      </div>
    )
  }
  if (!usuario) return <Navigate to="/login" state={{ de: location.pathname }} replace />
  return <>{children}</>
}

export function ProtegerRota({ caminho, children }: { caminho: string; children: ReactNode }) {
  const { usuario } = useAuth()
  if (!usuario) return null // ExigirLogin cuida do redirect
  if (!podeAcessar(usuario.perfil, caminho)) {
    return <Navigate to={HOME_POR_PERFIL[usuario.perfil]} replace />
  }
  return <>{children}</>
}
