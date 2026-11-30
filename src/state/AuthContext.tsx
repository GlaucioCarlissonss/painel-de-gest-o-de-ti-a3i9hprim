// Autenticação: usuário logado (sessão PocketBase) e controle de acesso por
// perfil. A sessão persiste sozinha — o SDK PocketBase guarda o token no
// localStorage e restaura via pb.authStore.onChange no primeiro mount.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from 'react'
import { ClientResponseError } from 'pocketbase'
import pb from '@/lib/pocketbase/client'
import { Perfil } from '@/lib/papeis'

export interface UsuarioLogado {
  id: string
  nome: string
  email: string
  perfil: Perfil
  /** Nome do técnico/cliente vinculado (timeline, "Minha Fila", filtro do portal). */
  nomeVinculo: string
}

interface AuthContexto {
  usuario: UsuarioLogado | null
  verificando: boolean
  entrar: (email: string, senha: string) => Promise<UsuarioLogado>
  sair: () => void
}

const Ctx = createContext<AuthContexto | null>(null)

/** Mapeia o usuário autenticado para o perfil do app, via vínculo no banco. */
async function resolverUsuario(): Promise<UsuarioLogado | null> {
  const rec = pb.authStore.record
  if (!rec?.id) return null
  const email = rec.email
  const nome = rec.name
  try {
    const vinculos = await pb.collection('usuarios_papeis').getFullList({
      filter: `email = "${email.replace(/"/g, '\\"')}"`,
      requestKey: null,
    })
    const v = vinculos[0]
    const perfil = (v?.perfil as Perfil | undefined) ?? 'admin'
    let nomeVinculo = nome
    if (perfil === 'cliente') {
      const alvo = await pb.collection('clientes').getFullList({
        filter: `contato_email = "${email.replace(/"/g, '\\"')}"`,
        requestKey: null,
      })
      nomeVinculo = alvo[0]?.nome ?? nome
    } else if (perfil !== 'admin') {
      const alvo = await pb.collection('tecnicos').getFullList({
        filter: `nome = "${(v?.nome_tecnico ?? nome).replace(/"/g, '\\"')}"`,
        requestKey: null,
      })
      nomeVinculo = alvo[0]?.nome ?? v?.nome_tecnico ?? nome
    }
    return { id: rec.id, nome, email, perfil, nomeVinculo }
  } catch {
    // Vínculo indisponível: sessão válida cai como admin (perfil mais amplo).
    return { id: rec.id, nome, email, perfil: 'admin', nomeVinculo: nome }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null)
  const [verificando, setVerificando] = useState(true)

  useEffect(() => {
    let vivo = true
    async function checar() {
      setVerificando(true)
      if (!pb.authStore.isValid) {
        if (vivo) {
          setUsuario(null)
          setVerificando(false)
        }
        return
      }
      // authRefresh renova o token e valida a sessão gravada no localStorage.
      try {
        await pb.collection('users').authRefresh()
        const u = await resolverUsuario()
        if (vivo) setUsuario(u)
      } catch {
        pb.authStore.clear()
        if (vivo) setUsuario(null)
      } finally {
        if (vivo) setVerificando(false)
      }
    }
    checar()
    return () => {
      vivo = false
    }
  }, [])

  const entrar = useCallback(async (email: string, senha: string) => {
    try {
      await pb.collection('users').authWithPassword(email, senha)
    } catch (e) {
      if (e instanceof ClientResponseError && e.status === 400) {
        throw new Error('E-mail ou senha incorretos.')
      }
      throw new Error('Não foi possível entrar. Verifique sua conexão e tente de novo.')
    }
    const u = await resolverUsuario()
    if (!u) throw new Error('Login realizado, mas não foi possível carregar o perfil do usuário.')
    setUsuario(u)
    return u
  }, [])

  const sair = useCallback(() => {
    pb.authStore.clear()
    setUsuario(null)
  }, [])

  const value = useMemo(
    () => ({ usuario, verificando, entrar, sair }),
    [usuario, verificando, entrar, sair],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthContexto {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
