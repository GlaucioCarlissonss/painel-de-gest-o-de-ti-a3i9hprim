// Telefones dos clientes para a notificação de SLA vencido (bloco da tela
// /admin/alertas-sla). Lê a coleção `clientes` direto (admin tem leitura) e
// salva o campo `contato_telefone` (texto livre — o hook extrai só os dígitos).
// Número vazio = cliente sem WhatsApp: o cron pula aquele chamado, sem erro.
import { useCallback, useEffect, useState } from 'react'
import { Loader2, Phone, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import pb from '@/lib/pocketbase/client'
import { normalizarE164 } from '@/services/alertasSla'
import { limparSessaoExpirada } from '@/state/errosGravacao'

interface ClienteTelefone {
  id: string
  nome: string
  telefone: string
}

export function TelefonesClientes() {
  const [clientes, setClientes] = useState<ClienteTelefone[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  // Edição por linha: id → valor digitado (só existe enquanto está editando).
  const [edicoes, setEdicoes] = useState<Record<string, string>>({})
  const [salvandoId, setSalvandoId] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const records = (await pb
        .collection('clientes')
        .getFullList({ sort: 'nome', requestKey: null })) as unknown as Record<string, unknown>[]
      setClientes(
        records.map((rec) => ({
          id: String(rec.id ?? ''),
          nome: String(rec.nome ?? ''),
          telefone: String(rec.contato_telefone ?? ''),
        })),
      )
    } catch (e) {
      if (!limparSessaoExpirada(e)) setErro('Falha ao carregar os clientes.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const salvar = async (c: ClienteTelefone) => {
    const digitado = (edicoes[c.id] ?? c.telefone).trim()
    if (digitado === c.telefone) return
    if (digitado !== '' && !normalizarE164(digitado)) {
      toast.error('Número inválido. Use DDI+DDD+número, ex.: 5511999998888 (ou deixe vazio).')
      return
    }
    setSalvandoId(c.id)
    try {
      await pb.collection('clientes').update(c.id, { contato_telefone: digitado })
      setClientes((antiga) => antiga.map((x) => (x.id === c.id ? { ...x, telefone: digitado } : x)))
      setEdicoes((antiga) => {
        const nova = { ...antiga }
        delete nova[c.id]
        return nova
      })
      toast.success(`Telefone de ${c.nome} salvo.`)
    } catch (e) {
      if (!limparSessaoExpirada(e)) toast.error(`Falha ao salvar o telefone de ${c.nome}.`)
    } finally {
      setSalvandoId(null)
    }
  }

  return (
    <section
      aria-labelledby="tit-telefones"
      className="rounded-xl border border-slate-200 bg-white"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
        <h2 id="tit-telefones" className="flex items-center gap-2 font-semibold text-slate-900">
          <Phone className="w-4 h-4 text-iarx-azul-claro" aria-hidden /> Telefones dos clientes
          (WhatsApp)
        </h2>
        <span className="text-xs text-slate-400">{clientes.length} cliente(s)</span>
      </div>
      <p className="px-4 pt-3 text-xs text-slate-500 max-w-3xl">
        Usado pela notificação “Notificar cliente sobre SLA vencido”. Formato DDI+DDD+número (ex.:
        5511999998888); vazio = cliente sem WhatsApp (ele não recebe a notificação).
      </p>

      {carregando ? (
        <p className="p-4 text-sm text-slate-500 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando clientes…
        </p>
      ) : erro ? (
        <p role="alert" className="p-4 text-sm text-red-600">
          {erro}
        </p>
      ) : clientes.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">Nenhum cliente cadastrado.</p>
      ) : (
        <ul className="p-4 space-y-3" role="list">
          {clientes.map((c) => {
            const valor = edicoes[c.id] ?? c.telefone
            const alterado = valor.trim() !== c.telefone
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <Label
                  htmlFor={`tel-cli-${c.id}`}
                  className="text-sm text-slate-700 font-medium min-w-40 flex-1"
                >
                  {c.nome}
                </Label>
                <Input
                  id={`tel-cli-${c.id}`}
                  value={valor}
                  onChange={(e) => setEdicoes((antiga) => ({ ...antiga, [c.id]: e.target.value }))}
                  placeholder="5511999998888"
                  autoComplete="off"
                  inputMode="tel"
                  className="max-w-56 font-mono"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void salvar(c)}
                  disabled={!alterado || salvandoId === c.id}
                  aria-label={`Salvar telefone de ${c.nome}`}
                  className="gap-1.5"
                >
                  {salvandoId === c.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Save className="w-3.5 h-3.5" aria-hidden />
                  )}
                  Salvar
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
