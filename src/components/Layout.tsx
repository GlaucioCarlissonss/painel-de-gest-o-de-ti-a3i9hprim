import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, LogOut, Bell, Search, AlertTriangle, RefreshCw } from 'lucide-react'
import BalaoSuporte from '@/components/BalaoSuporte'
import { useAuth } from '@/state/AuthContext'
import { useAppData } from '@/state/AppDataContext'
import { Button } from '@/components/ui/button'
import { ROTULO_PERFIL } from '@/lib/papeis'
import { iniciaisDe } from '@/components/badgesOperacao'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import SidebarNav, { AZUL_ATIVO } from '@/components/SidebarNav'
import LogoIarx, { AssinaturaIarx } from '@/components/LogoIarx'

// FUNDO CLARO NA CASCA (ord. do dono, 07/12/2026): a sidebar era navy #0F172A e
// agora é cinza claro neutro (#F4F5F7, borda #E2E4E8). Como o fundo clareou,
// TODO texto e ícone desta casca é escuro (#2B2F36 / #4B5563); o card do
// usuário no pé e o drawer do celular seguem a mesma regra. A página fica
// #FAFAFB, um tom abaixo da sidebar, para a barra ainda se destacar.

export default function Layout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const { usuario, sair } = useAuth()
  const { errosPorFonte, recarregar } = useAppData()

  const fontesComErro = (Object.entries(errosPorFonte) as [string, string | null][])
    .filter(([, msg]) => !!msg)
    .map(([fonte, msg]) => ({ fonte, msg: msg as string }))
  const temErro = fontesComErro.length > 0

  const tentarNovamente = () => {
    void recarregar()
  }

  const logout = () => {
    sair()
    navigate('/login', { replace: true })
  }

  const handleNavClick = () => {
    setMobileMenuOpen(false)
  }

  return (
    <div className="flex min-h-screen bg-[#FAFAFB] text-[#2B2F36] font-sans antialiased">
      {/* Sidebar Desktop (260px, cinza claro #F4F5F7) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[260px] lg:fixed lg:inset-y-0 bg-[#F4F5F7] text-[#2B2F36] border-r border-[#E2E4E8] z-30 select-none">
        {/* Brand block */}
        {/* Marca: nome da FERRAMENTA em destaque, "by IARX" pequeno na linha da
            descrição. Sobre fundo claro, cor de leitura (sem tonClaro). */}
        <div className="flex items-center gap-3 px-5 py-6 border-b border-[#E2E4E8]">
          <LogoIarx subtitulo="Locações & Atendimento" ferramenta="Service Desk" />
        </div>

        {/* Primary Navigation */}
        <SidebarNav onNavigate={handleNavClick} />

        {/* Bottom User Card — fundo branco sobre a sidebar clara */}
        <div className="p-4 border-t border-[#E2E4E8]">
          <div className="flex items-center justify-between gap-3 p-2 rounded-lg bg-white border border-[#E2E4E8]">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="flex items-center justify-center w-9 h-9 rounded-full text-white font-semibold text-xs shrink-0"
                style={{ backgroundColor: AZUL_ATIVO }}
                aria-hidden="true"
              >
                {iniciaisDe(usuario?.nome ?? '—')}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-[#2B2F36] truncate">
                  {usuario?.nome}
                </span>
                <span className="text-[11px] text-[#6B7280] truncate">
                  {usuario ? ROTULO_PERFIL[usuario.perfil] : ''}
                </span>
              </div>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Sair da sessão"
                  className="p-1.5 rounded-md text-[#6B7280] hover:text-[#2B2F36] hover:bg-[#EEF0F3] transition-colors"
                  onClick={logout}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">
                <p>Sair</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header (screen < 1024px) — cinza claro, texto escuro */}
      <header className="lg:hidden fixed top-0 inset-x-0 h-16 bg-[#F4F5F7] text-[#2B2F36] border-b border-[#E2E4E8] z-40 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-lg text-[#4B5563] hover:text-[#2B2F36] hover:bg-[#EEF0F3] transition-colors"
            aria-label="Abrir menu de navegação"
          >
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex items-center gap-2">
            <LogoIarx subtitulo="Locações & Atendimento" ferramenta="Service Desk" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex px-2 py-0.5 text-[11px] font-medium bg-white text-[#3C648C] border border-[#C9D4E2] rounded-full">
            Banco
          </span>
          <div
            className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-semibold"
            style={{ backgroundColor: AZUL_ATIVO }}
            aria-hidden="true"
          >
            {iniciaisDe(usuario?.nome ?? '—')}
          </div>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-50 transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Mobile Slide-in Drawer — mesmo cinza claro da sidebar */}
      <div
        className={`lg:hidden fixed inset-y-0 left-0 w-72 bg-[#F4F5F7] text-[#2B2F36] z-50 flex flex-col transform transition-transform duration-200 ease-in-out border-r border-[#E2E4E8] ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-[#E2E4E8]">
          <div className="flex items-center gap-2.5">
            <LogoIarx subtitulo="Locações & Atendimento" ferramenta="Service Desk" />
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#2B2F36] hover:bg-[#EEF0F3] transition-colors"
            aria-label="Fechar menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <SidebarNav onNavigate={handleNavClick} compact />

        <div className="p-4 border-t border-[#E2E4E8]">
          <div className="flex items-center justify-between gap-3 p-2 rounded-lg bg-white border border-[#E2E4E8]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 shrink-0 rounded-full text-white flex items-center justify-center text-xs font-semibold"
                style={{ backgroundColor: AZUL_ATIVO }}
                aria-hidden="true"
              >
                {iniciaisDe(usuario?.nome ?? '—')}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#2B2F36] truncate">{usuario?.nome}</div>
                <div className="text-[10px] text-[#6B7280] truncate">
                  {usuario ? ROTULO_PERFIL[usuario.perfil] : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="p-1 text-[#6B7280] hover:text-[#2B2F36]"
              onClick={logout}
              aria-label="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[260px]">
        {/* Top Bar for Desktop and Tablet (with Search, Bell and Demo pill) */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-[#E2E4E8] px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4 mt-16 lg:mt-0">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar equipamentos, chamados, clientes…"
                className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 hover:bg-slate-100/80 focus:bg-white text-slate-900 placeholder-slate-400 rounded-lg border border-[#E2E4E8] focus:outline-none focus:ring-2 focus:ring-[#3C648C]/20 focus:border-[#3C648C] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                  aria-label="Limpar busca"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Notification Bell */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  aria-label="Notificações"
                >
                  <Bell className="w-5 h-5" />
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full ring-2 ring-white" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p>Sem novas notificações</p>
              </TooltipContent>
            </Tooltip>

            {/* Demo indicator pill */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-iarx-amarelo-claro border border-iarx-amarelo-escuro/30 text-[#2F4676] text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-iarx-vermelho animate-pulse" />
              <span>Dados do banco</span>
            </div>
          </div>
        </header>

        {/* Banner de erro por fonte (carga resiliente) */}
        {temErro && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 lg:mx-8 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
            <p className="flex-1 min-w-[200px]">
              <strong>Falha ao carregar:</strong> {fontesComErro.map((f) => f.fonte).join(', ')} —
              as demais fontes seguem disponíveis.
            </p>
            <Button size="sm" variant="outline" onClick={tentarNovamente} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
            </Button>
          </div>
        )}

        {/* Dynamic Page Outlet */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>

        {/* Global Footer note */}
        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-[#E2E4E8] bg-white/60 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <span>Service Desk v1.0 · by</span>
            <AssinaturaIarx />
            <span className="text-slate-400">· Locação de Equipamentos de TI & Service Desk</span>
          </span>
          <span className="text-slate-400">Conectado ao banco Skip Cloud (PocketBase)</span>
        </footer>
      </div>

      {/* Balão flutuante de suporte rápido (FAQ) — todas as telas internas */}
      <BalaoSuporte />
    </div>
  )
}
