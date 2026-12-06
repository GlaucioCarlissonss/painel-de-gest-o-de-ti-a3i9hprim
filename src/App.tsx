import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppDataProvider } from './state/AppDataContext'
import { AuthProvider } from './state/AuthContext'
import { ExigirLogin, ProtegerRota } from './components/RouteGuard'
import Index from './pages/Index'
import NotFound from './pages/NotFound'
import Layout from './components/Layout'
import Login from './pages/Login'
import ChamadosCentral from './pages/ChamadosCentral'
import PortalCliente from './pages/PortalCliente'
import Relatorios from './pages/Relatorios'
import LocacoesGestao from './pages/LocacoesGestao'
import GestaoResultados from './pages/GestaoResultados'
import MapaFiliais from './pages/MapaFiliais'
import { PainelTv } from './pages/PainelTv'
import { TitulosPagar, TitulosReceber } from './pages/TitulosFinanceiro'
import Usuarios from './pages/Usuarios'
import Integracoes from './pages/Integracoes'
import WhatsAppAtendimento from './pages/WhatsAppAtendimento'
import PaineisTvAdmin from './pages/PaineisTvAdmin'
import AlertasSlaAdmin from './pages/AlertasSlaAdmin'

// ONLY IMPORT AND RENDER WORKING PAGES, NEVER ADD PLACEHOLDER COMPONENTS OR PAGES IN THIS FILE
// AVOID REMOVING ANY CONTEXT PROVIDERS FROM THIS FILE (e.g. TooltipProvider, Toaster, Sonner)

const App = () => (
  <BrowserRouter>
    <TooltipProvider>
      {/* Fase 3: sessão de login (AuthProvider) + estado operacional (AppDataProvider) */}
      <AuthProvider>
        <AppDataProvider>
          <Toaster />
          <Sonner />
          <Routes>
            <Route element={<Layout />}>
              <Route
                path="/"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/">
                      <Index />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/locacoes"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/locacoes">
                      <LocacoesGestao />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/chamados"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/chamados">
                      <ChamadosCentral />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/clientes"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/clientes">
                      <PortalCliente />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/relatorios"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/relatorios">
                      <Relatorios />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/gestao"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/gestao">
                      <GestaoResultados />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/mapa"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/mapa">
                      <MapaFiliais />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/financeiro/pagar"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/financeiro">
                      <TitulosPagar />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/usuarios"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/usuarios">
                      <Usuarios />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/financeiro/receber"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/financeiro">
                      <TitulosReceber />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/integracoes"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/integracoes">
                      <Integracoes />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/whatsapp"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/whatsapp">
                      <WhatsAppAtendimento />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/admin/paineis-tv"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/admin/paineis-tv">
                      <PaineisTvAdmin />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
              <Route
                path="/admin/alertas-sla"
                element={
                  <ExigirLogin>
                    <ProtegerRota caminho="/admin/alertas-sla">
                      <AlertasSlaAdmin />
                    </ProtegerRota>
                  </ExigirLogin>
                }
              />
            </Route>
            {/* /tv: painel de TV/monitor, público (somente leitura, sala compartilhada) — decisão documentada */}
            {/* /login: tela de acesso unificado */}
            <Route path="/tv" element={<PainelTv />} />
            <Route path="/login" element={<Login />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AppDataProvider>
      </AuthProvider>
    </TooltipProvider>
  </BrowserRouter>
)

export default App
