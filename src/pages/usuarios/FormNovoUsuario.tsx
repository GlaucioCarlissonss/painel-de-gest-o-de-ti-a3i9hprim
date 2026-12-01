// Formulário de criação de usuário (Fase 10) — tela /usuarios, só admin.
// Campos: nome, e-mail, perfil, vínculo (cliente da coleção `clientes` quando
// perfil=cliente; cargo quando técnico/admin) e senha inicial.
// Ao criar, mostra o bloco "Credenciais para envio" com e-mail, senha e botão
// copiar — a entrega ao usuário é manual (não há e-mail no app).
import { useEffect, useMemo, useState } from 'react'
import { Eye, EyeOff, Send, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Cliente } from '@/data/mockData'
import { PERFIS, Perfil, ROTULO_PERFIL } from '@/lib/papeis'
import { NovoUsuario, criarUsuario, gerarSenha } from '@/services/usuarios'
import { BlocoCredenciais } from './BlocoCredenciais'

interface Props {
  clientes: Cliente[]
  onCriado: () => void
}

export function FormNovoUsuario({ clientes, onCriado }: Props) {
  const [aberto, setAberto] = useState(false)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [perfil, setPerfil] = useState<Perfil>('cliente')
  const [vinculoCliente, setVinculoCliente] = useState('')
  const [cargo, setCargo] = useState('')
  const [senha, setSenha] = useState(gerarSenha())
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [credenciais, setCredenciais] = useState<{ email: string; senha: string } | null>(null)

  const isCliente = perfil === 'cliente'
  const emailValido = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email])
  const nomeVinculo = isCliente ? vinculoCliente : cargo
  const podeSalvar =
    nome.trim().length > 1 && emailValido && senha.length >= 8 && (!isCliente || !!vinculoCliente)

  useEffect(() => {
    if (isCliente && vinculoCliente === '' && clientes.length > 0) {
      setVinculoCliente(clientes[0].nome)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCliente, clientes.length])

  const limpar = () => {
    setNome('')
    setEmail('')
    setPerfil('cliente')
    setVinculoCliente(clientes.length > 0 ? clientes[0].nome : '')
    setCargo('')
    setSenha(gerarSenha())
    setMostrarSenha(false)
    setErro('')
  }

  const enviar = async () => {
    if (!podeSalvar || salvando) return
    setSalvando(true)
    setErro('')
    try {
      const dados: NovoUsuario = {
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
        perfil,
        cargo: cargo.trim(),
        vinculo: nomeVinculo.trim(),
        senha,
      }
      await criarUsuario(dados)
      setCredenciais({ email: dados.email, senha })
      onCriado()
      limpar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.')
    } finally {
      setSalvando(false)
    }
  }

  if (!aberto) {
    return (
      <Button
        size="sm"
        className="bg-blue-600 hover:bg-blue-700"
        onClick={() => {
          limpar()
          setAberto(true)
        }}
      >
        <UserPlus className="w-4 h-4 mr-1.5" aria-hidden /> Novo usuário
      </Button>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <form
        className="p-4 sm:p-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void enviar()
        }}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" aria-hidden /> Criar usuário
          </h3>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              limpar()
              setAberto(false)
            }}
            disabled={salvando}
          >
            Cancelar
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="usr-nome">Nome completo</Label>
            <Input
              id="usr-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="off"
              maxLength={120}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="usr-email">E-mail (login)</Label>
            <Input
              id="usr-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              placeholder="nome@empresa.com.br"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="usr-perfil">Perfil</Label>
            <Select value={perfil} onValueChange={(v) => setPerfil(v as Perfil)}>
              <SelectTrigger id="usr-perfil">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERFIS.map((p) => (
                  <SelectItem key={p.valor} value={p.valor}>
                    {p.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isCliente ? (
            <div className="space-y-1.5">
              <Label htmlFor="usr-vinculo">Vínculo (cliente)</Label>
              <Select value={vinculoCliente} onValueChange={setVinculoCliente}>
                <SelectTrigger id="usr-vinculo">
                  <SelectValue placeholder="Selecione o cliente" />
                </SelectTrigger>
                <SelectContent>
                  {clientes.map((c) => (
                    <SelectItem key={c.nome} value={c.nome}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="usr-cargo">Cargo</Label>
              <Input
                id="usr-cargo"
                value={cargo}
                onChange={(e) => setCargo(e.target.value)}
                autoComplete="off"
                maxLength={80}
                placeholder="Ex.: Técnico de campo"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="usr-senha">Senha inicial</Label>
            <div className="flex gap-2">
              <Input
                id="usr-senha"
                type={mostrarSenha ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="new-password"
                className="font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMostrarSenha((v) => !v)}
                aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                className="shrink-0"
              >
                {mostrarSenha ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                {mostrarSenha ? 'Ocultar' : 'Mostrar'}
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">
              Mínimo 8 caracteres.{' '}
              <button
                type="button"
                className="underline text-blue-600 hover:text-blue-700"
                onClick={() => setSenha(gerarSenha())}
              >
                Gerar outra
              </button>
            </p>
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

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={!podeSalvar || salvando}
            className="bg-blue-600 hover:bg-blue-700"
          >
            <Send className="w-4 h-4 mr-1.5" aria-hidden />{' '}
            {salvando ? 'Criando…' : 'Criar usuário'}
          </Button>
        </div>
      </form>

      {credenciais && (
        <BlocoCredenciais
          email={credenciais.email}
          senha={credenciais.senha}
          onFechar={() => {
            setCredenciais(null)
            setAberto(false)
          }}
        />
      )}
      {/* emailLogado não é usado no formulário — a trava "não rebaixar a si
          mesmo" é aplicada na lista, sobre o usuário logado. */}
    </div>
  )
}
