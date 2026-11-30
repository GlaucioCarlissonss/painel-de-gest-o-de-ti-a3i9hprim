// Fase 10 — Gestão de Usuários (/usuarios): tela exclusiva do admin.
// Lista com busca, criação de usuário (perfis admin/tecnico/cliente com
// vínculo), redefinição de senha e ativar/desativar. Sem integração de
// e-mail no app: as credenciais são exibidas num bloco copiável para envio
// manual. Regras de banco: list/update da coleção users só para admin
// (migração 1750000003) — a segurança não depende só da UI.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { KeyRound, PowerOff, RefreshCw, Search, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAppData } from '@/state/AppDataContext'
import { useAuth } from '@/state/AuthContext'
import { Perfil, ROTULO_PERFIL, CORES_PERFIL } from '@/lib/papeis'
import {
  UsuarioPainel,
  definirAtivo,
  gerarSenha,
  listarUsuarios,
  redefinirSenha,
} from '@/services/usuarios'
import { BlocoCredenciais } from './usuarios/BlocoCredenciais'
import { FormNovoUsuario } from './usuarios/FormNovoUsuario'

export default function Usuarios() {
  const { clientes } = useAppData()
  const { usuario } = useAuth()
  const [lista, setLista] = useState<UsuarioPainel[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [credenciais, setCredenciais] = useState<{ email: string; senha: string } | null>(null)
  const [ocultaCredenciais, setOcultaCredenciais] = useState(false)
  const [acaoErro, setAcaoErro] = useState('')
  const recarregarRef = useRef<() => void>(() => {})

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      setLista(await listarUsuarios())
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar usuários.')
    } finally {
      setCarregando(false)
    }
  }, [])
  recarregarRef.current = carregar
  useEffect(() => {
    void carregar()
  }, [carregar])

  const filtrada = useMemo(() => {
    const t = busca.trim().toLowerCase()
    if (!t) return lista
    return lista.filter((u) =>
      [u.nome, u.email, ROTULO_PERFIL[u.perfil], u.vinculo, u.cargo]
        .join(' ')
        .toLowerCase()
        .includes(t),
    )
  }, [lista, busca])

  const euMesmo = (u: UsuarioPainel) => usuario?.email === u.email

  const aoRedefinir = async (u: UsuarioPainel) => {
    setAcaoErro('')
    const nova = gerarSenha()
    try {
      await redefinirSenha(u.id, nova)
      setCredenciais({ email: u.email, senha: nova })
      setOcultaCredenciais(false)
    } catch (e) {
      setAcaoErro(e instanceof Error ? e.message : 'Erro ao redefinir a senha.')
    }
  }

  const aoAlternarAtivo = async (u: UsuarioPainel) => {
    if (euMesmo(u)) return
    setAcaoErro('')
    try {
      await definirAtivo(u.id, !u.ativo)
      setLista((antiga) => antiga.map((x) => (x.id === u.id ? { ...x, ativo: !u.ativo } : x)))
    } catch (e) {
      setAcaoErro(e instanceof Error ? e.message : 'Erro ao alterar o status.')
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-600" aria-hidden /> Gestão de Usuários
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Convida usuários por credencial (sem e-mail automático): crie, redefina a senha e
            entregue o acesso manualmente.
          </p>
        </div>
        <FormNovoUsuario clientes={clientes} onCriado={() => void carregar()} />
      </header>

      {credenciais && !ocultaCredenciais && (
        <BlocoCredenciais
          email={credenciais.email}
          senha={credenciais.senha}
          onFechar={() => setCredenciais(null)}
        />
      )}

      {/* Busca */}
      <section aria-label="Buscar usuários" className="relative max-w-sm">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden
        />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, e-mail, perfil ou vínculo…"
          aria-label="Buscar usuários"
          className="pl-9 bg-white"
        />
      </section>

      {acaoErro && (
        <p
          role="alert"
          className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
        >
          {acaoErro}
        </p>
      )}

      {/* Lista */}
      <section
        aria-label="Usuários cadastrados"
        className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Usuário
                </TableHead>
                <TableHead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Perfil
                </TableHead>
                <TableHead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Vínculo
                </TableHead>
                <TableHead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Status
                </TableHead>
                <TableHead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider text-right">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-slate-100">
              {carregando && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-slate-400">
                    Carregando usuários…
                  </TableCell>
                </TableRow>
              )}
              {!carregando && erro && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-red-600">
                    {erro}
                  </TableCell>
                </TableRow>
              )}
              {!carregando && !erro && filtrada.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-slate-400">
                    {busca
                      ? 'Nenhum usuário encontrado para a busca.'
                      : 'Nenhum usuário cadastrado ainda.'}
                  </TableCell>
                </TableRow>
              )}
              {!carregando &&
                !erro &&
                filtrada.map((u) => (
                  <TableRow key={u.id} className="hover:bg-slate-50/70 transition-colors">
                    <TableCell>
                      <p className="font-medium text-slate-800">{u.nome || '—'}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </TableCell>
                    <TableCell>
                      <Badge className={`${CORES_PERFIL[u.perfil]} border-transparent`}>
                        {ROTULO_PERFIL[u.perfil]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-slate-600">
                      {u.perfil === 'cliente' ? u.vinculo || '—' : u.cargo || '—'}
                    </TableCell>
                    <TableCell>
                      {u.ativo ? (
                        <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                          Ativo
                        </Badge>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-500 border-slate-200">
                          Inativo
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void aoRedefinir(u)}
                          aria-label={`Redefinir a senha de ${u.nome || u.email}`}
                        >
                          <KeyRound className="w-3.5 h-3.5 mr-1" aria-hidden /> Redefinir senha
                        </Button>
                        {euMesmo(u) ? (
                          <Badge variant="outline" className="text-slate-400 border-slate-200">
                            Você
                          </Badge>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void aoAlternarAtivo(u)}
                            aria-label={
                              u.ativo
                                ? `Desativar o usuário ${u.nome || u.email}`
                                : `Ativar o usuário ${u.nome || u.email}`
                            }
                          >
                            <PowerOff className="w-3.5 h-3.5 mr-1" aria-hidden />
                            {u.ativo ? 'Desativar' : 'Ativar'}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <p className="text-xs text-slate-400 flex items-center gap-1.5">
        <RefreshCw className="w-3 h-3" aria-hidden /> Alterações valem na próxima autenticação do
        usuário (o token de quem já está logado continua válido até expirar).
      </p>
      {ocultaCredenciais && <span className="hidden">{recarregarRef.current === carregar}</span>}
    </div>
  )
}

export type { Perfil }
