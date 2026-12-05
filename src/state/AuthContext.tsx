// Autenticação: usuário logado (sessão PocketBase) e controle de acesso por
// perfil. A sessão persiste sozinha — o SDK PocketBase guarda o token no
// localStorage e restaura via pb.authStore.onChange no primeiro mount.
// O provider também ESCUTA pb.authStore.onChange: quando qualquer gravação
// falha com 401 e limpa o authStore (src/state/errosGravacao.ts), o usuário é
// avisado "Sessão expirada — entre novamente" e volta ao login — nada finge
// sucesso.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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

/** Mapeia o usuário autenticado para o perfil do app.
 *  O perfil vem do campo `perfil` do próprio registro `users` (migração
 *  1750000002) e o vínculo com técnicos/clientes é resolvido por nome. */
async function resolverUsuario(): Promise<UsuarioLogado | null> {
  const rec = pb.authStore.record
  if (!rec?.id) return null
  const email = rec.email
  const nome = rec.name
  // Sem perfil gravado, o acesso é o mais restritivo possível: trata como
  // cliente (só vê o próprio portal). NUNCA cai para admin.
  const perfil: Perfil = rec.perfil === 'admin' || rec.perfil === 'tecnico' ? rec.perfil : 'cliente'
  let nomeVinculo = nome
  try {
    if (perfil === 'cliente') {
      const alvo = await pb.collection('clientes').getFullList({
        filter: `contato_email = "${email.replace(/"/g, '\\"')}"`,
        requestKey: null,
      })
      nomeVinculo = alvo[0]?.nome ?? rec.vinculo ?? nome
    } else {
      const alvo = await pb.collection('tecnicos').getFullList({
        filter: `nome = "${String(rec.vinculo ?? nome).replace(/"/g, '\\"')}"`,
        requestKey: null,
      })
      nomeVinculo = alvo[0]?.nome ?? rec.vinculo ?? nome
    }
  } catch {
    // Vínculo indisponível: mantém o perfil do registro e usa o nome do usuário.
    nomeVinculo = rec.vinculo ?? nome
  }
  return { id: rec.id, nome, email, perfil, nomeVinculo }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null)
  const [verificando, setVerificando] = useState(true)

  // Sessão caiu (401 → authStore.clear() em errosGravacao): avisa e desloga.
  // O listener é registrado uma única vez; sem ele, o app continuava exibindo
  // os dados locais como se nada tivesse acontecido.
  const avisouSessao = useRef(false)
  useEffect(() => {
    return pb.authStore.onChange(() => {
      if (pb.authStore.isValid) {
        avisouSessao.current = false
        return
      }
      setUsuario(null)
      if (!avisouSessao.current) {
        avisouSessao.current = true
        import('sonner').then(({ toast }) => {
          toast.error('Sessão expirada — entre novamente.')
        })
      }
    })
  }, [])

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
