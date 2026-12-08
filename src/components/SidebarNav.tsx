// Navegação agrupada por trabalho — nomenclatura segue a arquitetura de
// informação do repositório de referência STI.IARX (docs/08): grupos respondem
// "o que eu vim fazer aqui", e "Títulos a pagar/receber" em vez de "contas".
//
// FUNDO CLARO (ord. do dono, 07/12/2026): a sidebar deixou de ser navy #0F172A
// e passou a cinza claro neutro. Por isso TODO texto e ícone daqui é escuro —
// texto claro sobre claro é ilegível. Paleta: fundo #F4F5F7, borda #E2E4E8,
// texto #2B2F36, item ativo com fundo branco e barra azul #3C648C à esquerda.
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Box,
  Ticket,
  Users,
  BarChart3,
  Gauge,
  MapPin,
  Tv,
  UserCog,
  ArrowDownCircle,
  ArrowUpCircle,
  Plug,
  MessageCircle,
  MonitorPlay,
  BellRing,
} from 'lucide-react'
import { useAppData } from '@/state/AppDataContext'
import { useAuth } from '@/state/AuthContext'
import { podeAcessar } from '@/lib/papeis'
import { cn } from '@/lib/utils'

interface NavItemConfig {
  path: string
  label: string
  icon: React.ElementType
  /** true = item visível apenas para o perfil admin. */
  soAdmin?: boolean
}

const navItems: NavItemConfig[] = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/locacoes', label: 'Locações', icon: Box },
  { path: '/chamados', label: 'Chamados', icon: Ticket },
  { path: '/clientes', label: 'Clientes', icon: Users },
  { path: '/usuarios', label: 'Usuários', icon: UserCog },
  { path: '/relatorios', label: 'Relatórios', icon: BarChart3 },
  { path: '/gestao', label: 'Visão de Resultado', icon: Gauge },
  { path: '/mapa', label: 'Mapa das Filiais', icon: MapPin },
  { path: '/tv', label: 'Painel TV', icon: Tv },
  { path: '/financeiro/pagar', label: 'Títulos a Pagar', icon: ArrowDownCircle },
  { path: '/financeiro/receber', label: 'Títulos a Receber', icon: ArrowUpCircle },
  { path: '/integracoes', label: 'Integrações (API)', icon: Plug },
  { path: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
  // Somente admin: gerenciador dos Painéis de TV (rota protegida).
  { path: '/admin/paineis-tv', label: 'Painéis de TV', icon: MonitorPlay, soAdmin: true },
  // Somente admin: configuração dos alertas de SLA via WhatsApp.
  { path: '/admin/alertas-sla', label: 'Alertas de SLA', icon: BellRing, soAdmin: true },
]

/** Azul da marca nas letras = azul do item ativo (ord. do dono, 07/12/2026). */
export const AZUL_ATIVO = '#3C648C'

export default function SidebarNav({
  onNavigate,
  compact = false,
}: {
  onNavigate: () => void
  compact?: boolean
}) {
  const { chamados, locacoes } = useAppData()
  const { usuario } = useAuth()
  const py = compact ? 'py-4' : 'py-5'
  const contadores: Record<string, number> = {
    '/locacoes': locacoes.filter((l) => l.status !== 'Encerrado').length,
    '/chamados': chamados.filter((c) => c.status !== 'Fechado').length,
    '/clientes': chamados.filter((c) => c.abertoViaPortal && c.status !== 'Fechado').length,
  }
  // Fase 3: o perfil só vê os itens que pode acessar (cliente → portal,
  // técnico → chamados; admin vê tudo).
  const itens = navItems.filter(
    (item) =>
      usuario &&
      item.path !== '/tv' &&
      !(item.soAdmin && usuario.perfil !== 'admin') &&
      podeAcessar(usuario.perfil, item.path),
  )
  return (
    <nav className={`flex-1 px-3 ${py} space-y-1 overflow-y-auto`}>
      <div className="px-3 pb-2 text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">
        Menu Principal
      </div>
      {itens.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          end={item.path === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'relative flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 group',
              isActive
                ? 'bg-white text-[#2B2F36] font-semibold shadow-sm ring-1 ring-[#E2E4E8]'
                : 'text-[#4B5563] hover:text-[#2B2F36] hover:bg-white/70',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-md"
                  style={{ backgroundColor: AZUL_ATIVO }}
                />
              )}
              <div className="flex items-center gap-3 min-w-0">
                <item.icon
                  className={cn(
                    'w-5 h-5 shrink-0 transition-colors',
                    isActive ? '' : 'text-[#6B7280] group-hover:text-[#2B2F36]',
                  )}
                  style={isActive ? { color: AZUL_ATIVO } : undefined}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </div>
              {contadores[item.path] !== undefined && (
                <span
                  className={cn(
                    'inline-flex items-center justify-center px-2 py-0.5 text-xs font-semibold rounded-full shrink-0',
                    isActive
                      ? 'text-white'
                      : 'bg-[#E2E4E8] text-[#4B5563] group-hover:bg-[#D8DBE0]',
                  )}
                  style={isActive ? { backgroundColor: AZUL_ATIVO } : undefined}
                >
                  {contadores[item.path]}
                </span>
              )}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
