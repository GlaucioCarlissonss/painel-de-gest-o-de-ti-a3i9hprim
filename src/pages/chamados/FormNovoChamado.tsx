// Formulário de abertura de chamado com classificação automática de
// prioridade/SLA e designação automática via fila inteligente (Fases 6 e 7),
// com upload REAL de anexos (fotos jpg/png e documentos pdf) no PocketBase.
import { useMemo, useState } from 'react'
import { Wand2, Paperclip, X } from 'lucide-react'
import { toast } from 'sonner'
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
import { Textarea } from '@/components/ui/textarea'
import { Cliente, TipoChamado, Locacao, Chamado } from '@/data/mockData'
import { hoje } from '@/lib/hoje'
import {
  EntradaChamado,
  MATRIZ_SLA,
  PRAZOS_PROJETO_HORAS,
  classificarChamado,
  isTipoProjeto,
} from '@/lib/regras'
import { ANEXOS_ACEITOS, motivoRejeicao } from '@/services/anexos'

// Tipos de serviço do escopo amplo (Serviços & Atendimento): suporte, locação,
// hora-homem, manutenção, desenvolvimento, automações e agentes autônomos.
const TIPOS: TipoChamado[] = [
  'Suporte N1',
  'Suporte N2',
  'Suporte de TI',
  'Manutenção de Equipamentos',
  'Implementação',
  'Projeto de Infra',
  'Dados',
  'Locação de Equipamento',
  'Hora-Homem TI',
  'Desenvolvimento de Soluções',
  'Automação',
  'Automações',
  'Agentes Autônomos',
]

export interface FormChamado {
  cliente: string
  clienteId?: string
  tipo: TipoChamado
  equipamento: string
  descricao: string
  prazoHoras?: number
}

interface Props {
  clientes: Cliente[]
  locacoes: Locacao[]
  chamados: Chamado[]
  onEnviar: (entrada: EntradaChamado, anexos: File[]) => void
  onCancelar: () => void
}

export default function FormNovoChamado({
  clientes,
  locacoes,
  chamados,
  onEnviar,
  onCancelar,
}: Props) {
  const [form, setForm] = useState<FormChamado>({
    cliente: '',
    tipo: 'Suporte N1',
    equipamento: '',
    descricao: '',
  })
  const [anexos, setAnexos] = useState<File[]>([])
  const tipoProjeto = isTipoProjeto(form.tipo)

  const equipamentosDoCliente = useMemo(
    () =>
      locacoes
        .filter((l) => l.cliente === form.cliente && l.status !== 'Encerrado')
        .map((l) => l.equipamento),
    [form.cliente, locacoes],
  )

  // Pré-visualização ao vivo da classificação automática (Fase 6)
  const previsao = useMemo(
    () =>
      form.cliente
        ? classificarChamado(
            {
              clienteNome: form.cliente,
              clienteId: form.clienteId,
              tipo: form.tipo,
              descricao: form.descricao,
              equipamento: form.equipamento || undefined,
              prazoHoras: tipoProjeto ? form.prazoHoras : undefined,
            },
            {
              clientes,
              locacoes,
              chamadosExistentes: chamados,
              agora: hoje(),
            },
          )
        : null,
    [form, clientes, locacoes, chamados],
  )

  const envioOk = form.cliente && form.descricao && (!tipoProjeto || form.prazoHoras)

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

  const removerAnexo = (indice: number) => setAnexos((prev) => prev.filter((_, i) => i !== indice))

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!envioOk) return
    onEnviar(
      {
        clienteNome: form.cliente,
        clienteId: form.clienteId,
        tipo: form.tipo,
        descricao: form.descricao,
        equipamento: form.equipamento || undefined,
        prazoHoras: tipoProjeto ? form.prazoHoras : undefined,
      },
      anexos,
    )
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="chamado-cliente">Cliente *</Label>
          <Select
            value={form.clienteId ?? ''}
            onValueChange={(v) => {
              const escolhido = clientes.find((c) => c.id === v)
              setForm((f) => ({
                ...f,
                clienteId: v,
                cliente: escolhido?.nome ?? '',
                equipamento: '',
              }))
            }}
          >
            <SelectTrigger id="chamado-cliente">
              <SelectValue placeholder="Selecione o cliente" />
            </SelectTrigger>
            <SelectContent>
              {clientes.map((c) => (
                <SelectItem key={c.id ?? c.nome} value={c.id ?? c.nome}>
                  {c.nome}
                  {c.critico ? ' · crítico' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Tipo de chamado *</Label>
          <Select
            value={form.tipo}
            onValueChange={(v) => setForm((f) => ({ ...f, tipo: v as TipoChamado }))}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIPOS.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="chamado-equipamento">Equipamento</Label>
          {equipamentosDoCliente.length > 0 ? (
            <Select
              value={form.equipamento}
              onValueChange={(v) => setForm((f) => ({ ...f, equipamento: v }))}
            >
              <SelectTrigger id="chamado-equipamento">
                <SelectValue placeholder="Selecione o equipamento" />
              </SelectTrigger>
              <SelectContent>
                {equipamentosDoCliente.map((eq) => (
                  <SelectItem key={eq} value={eq}>
                    {eq}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id="chamado-equipamento"
              value={form.equipamento}
              onChange={(e) => setForm((f) => ({ ...f, equipamento: e.target.value }))}
              placeholder="Ex.: Impressora Laserjet M404"
            />
          )}
        </div>

        {/* Prazo manual — obrigatório para Implementações/Projetos (Fase 6) */}
        {tipoProjeto && (
          <div className="space-y-1.5">
            <Label>Prazo manual (horas) *</Label>
            <Select
              value={form.prazoHoras ? String(form.prazoHoras) : ''}
              onValueChange={(v) => setForm((f) => ({ ...f, prazoHoras: Number(v) }))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Definir prazo" />
              </SelectTrigger>
              <SelectContent>
                {PRAZOS_PROJETO_HORAS.map((h) => (
                  <SelectItem key={h} value={String(h)}>
                    {h}h ({Math.round(h / 24)} dia{h >= 48 ? 's' : ''})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="chamado-descricao">Descrição do problema *</Label>
        <Textarea
          id="chamado-descricao"
          rows={3}
          value={form.descricao}
          onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))}
          placeholder="Descreva o ocorrido, o impacto e o que já foi tentado…"
        />
      </div>

      {/* Anexos reais (fotos e documentos) — upload no PocketBase */}
      <div className="space-y-1.5">
        <Label htmlFor="chamado-anexos">Anexos (fotos ou PDF, máx. 20 MB cada)</Label>
        <label
          className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 transition-colors"
          htmlFor="chamado-anexos"
        >
          <Paperclip className="w-4 h-4" />
          <span>Adicionar print, foto ou documento</span>
        </label>
        <input
          id="chamado-anexos"
          type="file"
          className="sr-only"
          accept={ANEXOS_ACEITOS}
          multiple
          onChange={(e) => receberAnexos(e.target.files)}
        />
        {anexos.length > 0 && (
          <ul className="space-y-1">
            {anexos.map((f, i) => (
              <li
                key={`${f.name}-${i}`}
                className="flex items-center justify-between gap-2 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600"
              >
                <span className="truncate">{f.name}</span>
                <button
                  type="button"
                  onClick={() => removerAnexo(i)}
                  className="text-slate-400 hover:text-red-600"
                  aria-label={`Remover anexo ${f.name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Pré-visualização da classificação automática */}
      {previsao && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 space-y-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-800 uppercase tracking-wide">
            <Wand2 className="w-3.5 h-3.5" /> Classificação automática
          </p>
          <p className="text-sm text-slate-700">
            Prioridade <strong>{previsao.prioridade}</strong>
            {!tipoProjeto && (
              <>
                {' '}
                · SLA{' '}
                <strong>
                  {
                    MATRIZ_SLA[
                      form.tipo as
                        | 'Suporte N1'
                        | 'Suporte N2'
                        | 'Suporte de TI'
                        | 'Manutenção de Equipamentos'
                    ][previsao.prioridade]
                  }
                  h
                </strong>
              </>
            )}
            {tipoProjeto && <> · prazo manual</>}
            {previsao.escalonar && (
              <>
                {' '}
                · <strong className="text-amber-700">escalona automático</strong>
              </>
            )}
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-xs text-slate-600">
            {previsao.motivos.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          {!tipoProjeto && (
            <p className="text-xs text-slate-500">
              Designação automática: N{form.tipo === 'Suporte N2' ? '2' : '1'} → técnico do nível
              com menor carga; projetos ficam para designação manual do gestor.
            </p>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!envioOk} className="bg-blue-600 hover:bg-blue-700">
          Abrir chamado
        </Button>
      </div>
    </form>
  )
}
