// Tela de login unificada (Fase 3): e-mail + senha, redirecionamento por
// perfil depois do login e credenciais de demonstração visíveis (ambiente
// controlado pelo próprio usuário). Visual segue o painel (navy #0F172A).
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Loader2, LogIn, Monitor } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/state/AuthContext'
import { PERFIS, HOME_POR_PERFIL } from '@/lib/papeis'

// Usuários de demonstração criados pela migração 1750000002 (seed idempotente).
const DEMO = [
  { perfil: 'Admin / Gestor', email: 'admin@itloc.com.br', senha: 'admin123' },
  { perfil: 'Técnico N1/N2', email: 'tecnico@itloc.com.br', senha: 'tecnico123' },
  { perfil: 'Cliente externo', email: 'cliente@itloc.com.br', senha: 'cliente123' },
]

export default function Login() {
  const { usuario, verificando, entrar } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  // Já logado: vai direto para a home do próprio perfil.
  const destino =
    (location.state as { de?: string } | null)?.de ?? HOME_POR_PERFIL[usuario?.perfil ?? 'admin']
  useEffect(() => {
    document.title = 'Entrar | ITLoc Gestão'
  }, [])

  if (!verificando && usuario) return <Navigate to={destino} replace />

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (enviando) return
    setErro(null)
    setEnviando(true)
    try {
      const u = await entrar(email.trim(), senha)
      const state = location.state as { de?: string } | null
      navigate(state?.de ?? HOME_POR_PERFIL[u.perfil], { replace: true })
    } catch (ex) {
      setErro(ex instanceof Error ? ex.message : 'Falha ao entrar.')
    } finally {
      setEnviando(false)
    }
  }

  const preencherDemo = (em: string, se: string) => {
    setEmail(em)
    setSenha(se)
    setErro(null)
  }

  return (
    <div className="min-h-dvh bg-[#F1F5F9] flex flex-col lg:flex-row font-sans">
      {/* Coluna esquerda: marca e contexto (navy) */}
      <aside className="lg:w-[42%] bg-[#0F172A] text-slate-100 flex flex-col justify-between p-8 lg:p-12">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-blue-600 shadow-md shadow-blue-900/30">
            <Monitor className="w-6 h-6" aria-hidden />
          </div>
          <div>
            <p className="text-lg font-semibold text-white leading-tight">ITLoc Gestão</p>
            <p className="text-xs text-slate-400">Locações &amp; Service Desk</p>
          </div>
        </div>
        <div className="my-10 lg:my-0">
          <h1 className="text-3xl lg:text-4xl font-bold text-white leading-tight max-w-md">
            Painel de Gestão de TI
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-300 max-w-md">
            Locação de equipamentos, service desk com SLA e visão de resultado — um acesso unificado
            para gestores, técnicos e clientes.
          </p>
        </div>
        <p className="text-xs text-slate-500">Conectado ao banco Skip Cloud (PocketBase)</p>
      </aside>

      {/* Coluna direita: formulário */}
      <main className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <h2 className="text-2xl font-bold text-slate-900">Entrar no painel</h2>
          <p className="text-sm text-slate-500 mt-1 mb-6">
            Use suas credenciais — cada perfil cai na sua área automaticamente.
          </p>

          <form noValidate onSubmit={enviar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">E-mail</Label>
              <Input
                id="login-email"
                type="email"
                name="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                placeholder="voce@empresa.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-senha">Senha</Label>
              <div className="relative">
                <Input
                  id="login-senha"
                  type={mostrarSenha ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  className="pr-10"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  required
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0 top-0 h-full w-10 text-slate-400 hover:text-slate-600"
                  aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={mostrarSenha}
                  onClick={() => setMostrarSenha((v) => !v)}
                >
                  {mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
            </div>

            {erro && (
              <p
                role="alert"
                className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {erro}
              </p>
            )}

            <Button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700"
              aria-disabled={enviando}
            >
              {enviando ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />
                  Entrando…
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 mr-2" aria-hidden />
                  Entrar
                </>
              )}
            </Button>
          </form>

          {/* Credenciais de demonstração (ambiente controlado pelo usuário) */}
          <section
            aria-label="Credenciais de demonstração"
            className="mt-8 rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Usuários de demonstração
            </p>
            <ul className="space-y-2" role="list">
              {DEMO.map((d) => (
                <li
                  key={d.email}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-700">{d.perfil}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {d.email} · {d.senha}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => preencherDemo(d.email, d.senha)}
                  >
                    Usar
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-slate-400 mt-3">
              Perfis: {PERFIS.map((p) => p.rotulo).join(' · ')}. Ambiente de demonstração.
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}
