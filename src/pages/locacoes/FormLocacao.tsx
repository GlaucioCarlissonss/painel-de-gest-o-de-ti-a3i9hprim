// Formulário/diálogo de locação: cadastro, edição, renovação e anexos.
// Novo: seletor "Criar a partir de contrato pronto" (contratos_modelo) que
// pré-preenche tipo, período e valor (editáveis depois) e upload real de
// anexos (fotos jpg/png e documentos pdf) gravados no PocketBase.
import { useEffect, useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TipoEquipamento } from '@/data/mockData'
import { NovaLocacao } from '@/state/AppDataContext'
import { parseDataBR, formatarDataBR } from '@/lib/regras'
import { ANEXOS_ACEITOS, motivoRejeicao, urlDeAnexo } from '@/services/anexos'

const TIPOS_EQUIPAMENTO: TipoEquipamento[] = [
  'Impressora Laser',
  'Impressora Térmica',
  'Notebook',
  'Computador Desktop',
  'Tablet / Mobile',
]

export interface LocacaoEdicao extends NovaLocacao {
  id: string
  status: 'Ativo' | 'Vencendo em 7 dias' | 'Encerrado'
  /** Anexos já gravados no PocketBase (nomes de arquivo). */
  anexos?: string[]
}

interface Props {
  aberto: boolean
  /** null = cadastro; objeto = edição */
  locacao: LocacaoEdicao | null
  clientes: string[]
  contratosModelo: ContratoModeloView[]
  /** Retorna promessa: o diálogo só fecha quando o banco confirma a gravação. */
  onSalvar: (dados: NovaLocacao, anexos: File[]) => Promise<void> | void
  onFechar: () => void
}

/** Forma pública do contrato pronto usada pelo formulário. */
export interface ContratoModeloView {
  id: string
  nome: string
  cliente: string
  tipoEquipamento: string
  periodoMeses: number
  valorMensal: number
  clausulas: string
}

const vazio = (cliente = ''): NovaLocacao => ({
  cliente,
  equipamento: '',
  tipoEquipamento: 'Notebook',
  dataInicio: formatarDataBR(new Date()),
  dataFim: '',
  valorMensal: 0,
})

export default function FormLocacao({
  aberto,
  locacao,
  clientes,
  contratosModelo,
  onSalvar,
  onFechar,
}: Props) {
  const isEdicao = Boolean(locacao)
  const [form, setForm] = useState<NovaLocacao>(vazio())
  const [valorTexto, setValorTexto] = useState('')
  const [modeloId, setModeloId] = useState('')
  const [anexos, setAnexos] = useState<File[]>([])
  const [salvando, setSalvando] = useState(false)
  const anexosGravados = locacao?.anexos ?? []
  const idLocacao = locacao?.id ?? ''

  useEffect(() => {
    if (!aberto) return
    if (locacao) {
      const { id: _id, status: _s, ...resto } = locacao
      setForm({ ...resto })
      setValorTexto(String(resto.valorMensal))
    } else {
      setForm(vazio())
      setValorTexto('')
    }
    setModeloId('')
    setAnexos([])
  }, [aberto, locacao])

  const modeloEscolhido = useMemo(
    () => contratosModelo.find((m) => m.id === modeloId) ?? null,
    [contratosModelo, modeloId],
  )

  const aplicarModelo = (id: string) => {
    setModeloId(id)
    const m = contratosModelo.find((x) => x.id === id)
    if (!m) return
    const inicio = parseDataBR(form.dataInicio)
    const fim = new Date(inicio)
    fim.setMonth(fim.getMonth() + (m.periodoMeses || 12))
    setForm((f) => ({
      ...f,
      tipoEquipamento: (TIPOS_EQUIPAMENTO.includes(m.tipoEquipamento as TipoEquipamento)
        ? m.tipoEquipamento
        : 'Notebook') as TipoEquipamento,
      dataFim: formatarDataBR(fim),
      valorMensal: m.valorMensal,
    }))
    setValorTexto(String(m.valorMensal))
    if (m.cliente && clientes.includes(m.cliente)) set('cliente', m.cliente)
  }

  const set = <K extends keyof NovaLocacao>(campo: K, valor: NovaLocacao[K]) =>
    setForm((f) => ({ ...f, [campo]: valor }))

  const receberAnexos = (lista: FileList | null) => {
    if (!lista) return
    const aceitos: File[] = []
    for (const f of Array.from(lista)) {
      const motivo = motivoRejeicao(f)
      if (motivo) {
        toast.error(motivo)
        continue
      }
      aceitos.push(f)
    }
    setAnexos((prev) => [...prev, ...aceitos].slice(0, 10))
  }

  const valido =
    form.cliente.trim() &&
    form.equipamento.trim() &&
    /^\d{2}\/\d{2}\/\d{4}$/.test(form.dataInicio) &&
    /^\d{2}\/\d{2}\/\d{4}$/.test(form.dataFim) &&
    parseDataBR(form.dataFim).getTime() > parseDataBR(form.dataInicio).getTime() &&
    Number(valorTexto) > 0

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valido || salvando) return
    setSalvando(true)
    try {
      // Fecha o diálogo SÓ depois de a gravação ser confirmada pelo banco;
      // se falhar, o formulário permanece aberto e o erro é mostrado (toast
      // exibido pelo provider/serviço — aqui só seguramos a rejeição).
      await onSalvar(
        { ...form, cliente: form.cliente.trim(), valorMensal: Number(valorTexto) },
        anexos,
      )
      onFechar()
    } catch {
      // Erro já notificado ao usuário; mantém o formulário aberto.
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdicao ? 'Editar locação' : 'Nova locação'}</DialogTitle>
          <DialogDescription>
            {isEdicao
              ? 'Ajuste equipamento, período ou valor da locação selecionada.'
              : 'Cadastre a locação de equipamentos para um cliente.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          {!isEdicao && (
            <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
              <Label htmlFor="loc-modelo" className="flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" /> Criar a partir de contrato pronto
              </Label>
              <Select value={modeloId} onValueChange={aplicarModelo}>
                <SelectTrigger id="loc-modelo">
                  <SelectValue placeholder="Selecione um contrato pronto (opcional)" />
                </SelectTrigger>
                <SelectContent>
                  {contratosModelo.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {modeloEscolhido && (
                <p className="text-xs text-slate-600">
                  {modeloEscolhido.tipoEquipamento} · {modeloEscolhido.periodoMeses} meses ·
                  preenche tipo, período e valor (editáveis abaixo).
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Cliente *</Label>
              {isEdicao ? (
                <Input value={form.cliente} disabled />
              ) : (
                <Select value={form.cliente} onValueChange={(v) => set('cliente', v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {clientes.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Tipo de equipamento *</Label>
              <Select
                value={form.tipoEquipamento}
                onValueChange={(v) => set('tipoEquipamento', v as TipoEquipamento)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_EQUIPAMENTO.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="loc-equipamento">Equipamento *</Label>
              <Input
                id="loc-equipamento"
                value={form.equipamento}
                onChange={(e) => set('equipamento', e.target.value)}
                placeholder="Ex.: 10× Notebooks Acer"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loc-inicio">Início (dd/mm/aaaa) *</Label>
              <Input
                id="loc-inicio"
                value={form.dataInicio}
                onChange={(e) => set('dataInicio', e.target.value)}
                placeholder="dd/mm/aaaa"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loc-fim">Fim (dd/mm/aaaa) *</Label>
              <Input
                id="loc-fim"
                value={form.dataFim}
                onChange={(e) => set('dataFim', e.target.value)}
                placeholder="dd/mm/aaaa"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loc-valor">Valor mensal (R$) *</Label>
              <Input
                id="loc-valor"
                type="number"
                min={0}
                step="0.01"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
                placeholder="0,00"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loc-anexos">Anexos (fotos ou PDF, máx. 20 MB cada)</Label>
              <Input
                id="loc-anexos"
                type="file"
                accept={ANEXOS_ACEITOS}
                multiple
                onChange={(e) => receberAnexos(e.target.files)}
              />
              {anexos.length > 0 && (
                <ul className="text-xs text-slate-500 list-disc pl-4">
                  {anexos.map((f, i) => (
                    <li key={`${f.name}-${i}`}>{f.name}</li>
                  ))}
                </ul>
              )}
              {isEdicao && anexosGravados.length > 0 && (
                <div className="mt-2 space-y-1">
                  <p className="text-xs font-semibold text-slate-600">Anexos já gravados:</p>
                  <ul className="space-y-0.5">
                    {anexosGravados.map((nome) => (
                      <li key={nome}>
                        <a
                          href={urlDeAnexo('locacoes', idLocacao, nome)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline break-all"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          {nome}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={!valido || salvando}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {salvando ? 'Salvando…' : isEdicao ? 'Salvar alterações' : 'Cadastrar locação'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
