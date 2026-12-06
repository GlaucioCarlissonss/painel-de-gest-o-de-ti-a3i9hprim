// Perfis de acesso do painel e o que cada um pode ver (Fase 3).
// cliente → apenas o Portal do Cliente; tecnico → fila/kanban/detalhe de
// chamados; admin → tudo. /tv é pública (monitor em sala comum, só leitura).
export type Perfil = 'admin' | 'tecnico' | 'cliente'

export interface RotuloPerfil {
  valor: Perfil
  rotulo: string
  descricao: string
}

export const PERFIS: RotuloPerfil[] = [
  { valor: 'admin', rotulo: 'Admin / Gestor', descricao: 'Acesso total ao painel' },
  { valor: 'tecnico', rotulo: 'Técnico N1/N2', descricao: 'Fila de atendimento e chamados' },
  { valor: 'cliente', rotulo: 'Cliente externo', descricao: 'Portal com seus dados' },
]

export const ROTULO_PERFIL: Record<Perfil, string> = {
  admin: 'Admin / Gestor',
  tecnico: 'Técnico',
  cliente: 'Cliente externo',
}

/** Destino após o login, por perfil. */
export const HOME_POR_PERFIL: Record<Perfil, string> = {
  admin: '/',
  tecnico: '/chamados',
  cliente: '/clientes',
}

/** Rotas exclusivas do admin (não aparecem nos outros perfis). */
export const ROTAS_ADMIN = ['/admin/paineis-tv', '/admin/alertas-sla']

/** Rotas permitidas por perfil (além das comuns). null = acesso total. */
export const ROTAS_POR_PERFIL: Record<Perfil, string[] | null> = {
  admin: null, // admin acessa tudo, inclusive ROTAS_ADMIN
  tecnico: ['/chamados', '/whatsapp'],
  cliente: ['/clientes'],
}

/** Caminhos que o painel TV e páginas públicas ocupam (sem login). */
export const ROTAS_PUBLICAS = ['/tv', '/login']

/** Cores dos badges de perfil (tela /usuarios), na paleta do app. */
export const CORES_PERFIL: Record<Perfil, string> = {
  admin: 'bg-violet-50 text-violet-700 border-violet-200',
  tecnico: 'bg-iarx-azul-claro-claro/15 text-iarx-azul-claro-escuro border-iarx-azul-claro/30',
  cliente: 'bg-iarx-amarelo-claro text-iarx-amarelo-escuro border-iarx-amarelo/30',
}

/** O perfil pode abrir esta rota? admin = null = tudo liberado. */
export function podeAcessar(perfil: Perfil, caminho: string): boolean {
  const permitidas = ROTAS_POR_PERFIL[perfil]
  if (permitidas === null) return true
  return permitidas.some((p) => caminho === p || caminho.startsWith(p + '/'))
}
