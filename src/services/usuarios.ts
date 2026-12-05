// Serviço de gestão de usuários (Fase 10): CRUD na coleção auth `users`
// para a tela /usuarios (acesso exclusivo do admin).
// - Criar usuário: pb.collection('users').create (createRule = admin).
// - Redefinir senha: update com `password`/`passwordConfirm` — o admin tem
//   acesso de gerência (manageRule/oldPassword dispensado pelo PocketBase
//   quando a updateRule é satisfeita por quem muda a senha de outrem).
// - Ativar/desativar: campo `ativo` (migração 1750000003); desativar NÃO
//   autentica mais (regra da auth: @request.auth.ativo = true).
// Idioma: todas as mensagens em português.
import pb from '@/lib/pocketbase/client'
import { Perfil } from '@/lib/papeis'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { limparSessaoExpirada } from '@/state/errosGravacao'

export interface UsuarioPainel {
  id: string
  nome: string
  email: string
  perfil: Perfil
  cargo: string
  vinculo: string
  ativo: boolean
  criadoEm: string // ISO
}

export interface NovoUsuario {
  nome: string
  email: string
  perfil: Perfil
  cargo: string
  vinculo: string
  senha: string
}

export function gerarSenha(tamanho = 10): string {
  const minus = 'abcdefghijkmnopqrstuvwxyz'
  const maius = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const digitos = '23456789'
  const simbolos = '!@#$%&*'
  const todos = minus + maius + digitos + simbolos
  // Sorteio com crypto.getRandomValues (sem viés de módulo simples).
  const sorteio = (alfabeto: string, n: number): string[] => {
    const bytes = new Uint32Array(n)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (b) => alfabeto[b % alfabeto.length])
  }
  const partes = [
    ...sorteio(minus, 3),
    ...sorteio(maius, 3),
    ...sorteio(digitos, 2),
    ...sorteio(simbolos, 1),
    ...sorteio(todos, Math.max(0, tamanho - 9)),
  ]
  // Embaralhamento Fisher–Yates com crypto.
  for (let i = partes.length - 1; i > 0; i--) {
    const bytes = new Uint32Array(1)
    crypto.getRandomValues(bytes)
    const j = bytes[0] % (i + 1)
    ;[partes[i], partes[j]] = [partes[j], partes[i]]
  }
  return partes.join('')
}

function paraUsuarioPainel(rec: Record<string, unknown>): UsuarioPainel {
  const perfilBruto = String(rec.perfil ?? '')
  const perfil: Perfil =
    perfilBruto === 'admin' || perfilBruto === 'tecnico' ? perfilBruto : 'cliente'
  return {
    id: String(rec.id ?? ''),
    nome: String(rec.name ?? ''),
    email: String(rec.email ?? ''),
    perfil,
    cargo: String(rec.cargo ?? ''),
    vinculo: String(rec.vinculo ?? ''),
    ativo: rec.ativo !== false, // indefinido = ativo (registros antigos)
    criadoEm: String(rec.created ?? ''),
  }
}

/** Lista todos os usuários (listRule = admin). Ordena por e-mail. */
export async function listarUsuarios(): Promise<UsuarioPainel[]> {
  const recs = await pb.collection('users').getFullList({ sort: 'email', requestKey: null })
  return (recs as unknown as Record<string, unknown>[]).map(paraUsuarioPainel)
}

/** Cria o usuário. Retorna o registro criado (com o id). */
export async function criarUsuario(dados: NovoUsuario): Promise<UsuarioPainel> {
  try {
    const rec = await pb.collection('users').create({
      email: dados.email.trim().toLowerCase(),
      password: dados.senha,
      passwordConfirm: dados.senha,
      name: dados.nome.trim(),
      perfil: dados.perfil,
      cargo: dados.cargo.trim(),
      vinculo: dados.vinculo.trim(),
      verified: true,
      ativo: true,
    })
    return paraUsuarioPainel(rec as unknown as Record<string, unknown>)
  } catch (e) {
    throw new Error(traduzErro(e, 'Não foi possível criar o usuário.'))
  }
}

/** Redefine a senha do usuário (sem senha antiga — admin, manage access). */
export async function redefinirSenha(id: string, novaSenha: string): Promise<void> {
  try {
    await pb.collection('users').update(id, { password: novaSenha, passwordConfirm: novaSenha })
  } catch (e) {
    throw new Error(traduzErro(e, 'Não foi possível redefinir a senha.'))
  }
}

/** Ativa ou desativa o usuário (campo `ativo` da migração 1750000003). */
export async function definirAtivo(id: string, ativo: boolean): Promise<void> {
  try {
    await pb.collection('users').update(id, { ativo })
  } catch (e) {
    throw new Error(traduzErro(e, 'Não foi possível alterar o status do usuário.'))
  }
}

/**Traduz os erros mais comuns do PocketBase para português. */
function traduzErro(e: unknown, fallback: string): string {
  // 401 → sessão caiu: limpa o authStore; o AuthContext avisa e desloga.
  if (limparSessaoExpirada(e)) return 'Sessão expirada — entre novamente.'
  const msg = getErrorMessage(e)
  if (/Failed to create record/i.test(msg) || /validation/i.test(msg)) {
    if (/email/i.test(msg)) return 'E-mail inválido ou já cadastrado.'
    if (/password/i.test(msg)) return 'A senha não cumpre o mínimo exigido (8 caracteres).'
  }
  if (/autorefresh|authRefresh|401/i.test(msg)) return 'Sessão expirada. Entre de novo.'
  return `${fallback} (${msg})`
}
