// Bot de abertura guiada de chamado no portal do cliente (Fase 8):
// fluxo passo a passo — "Qual equipamento?" → "Qual o problema?" →
// "Classificação automática aplicada" — reaproveitando as regras da Fase 6
// (src/lib/regras.ts). No passo do problema o cliente pode anexar fotos
// (jpg/png) e documentos PDF; os arquivos vão no upload real do chamado
// (FormData → campo file `anexos` do PocketBase, via abrirChamado).
import { useId, useMemo, useState } from 'react'
import { Bot, CheckCircle2, ChevronLeft, Paperclip, Send, Wand2, X } from 'lucide-react'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Locacao, TipoChamado, fmtBRL } from '@/data/mockData'
import { hoje } from '@/lib/hoje'
import {
  EntradaChamado,
  PRAZOS_PROJETO_HORAS,
  classificarChamado,
  isTipoProjeto,
} from '@/lib/regras'
import { useAppData } from '@/state/AppDataContext'
import { ANEXOS_ACEITOS, motivoRejeicao } from '@/services/anexos'
import { toast } from 'sonner'

const TIPOS_PORTAL: { valor: TipoChamado; rotulo: string }[] = [
  { valor: 'Suporte N1', rotulo: 'Problema do dia a dia (suporte)' },
  { valor: 'Suporte N2', rotulo: 'Problema mais grave / rede / servidor' },
  { valor: 'Implementação', rotulo: 'Novo equipamento / instalação' },
  { valor: 'Projeto de Infra', rotulo: 'Projeto de infraestrutura' },
  { valor: 'Dados', rotulo: 'Relatórios e dados' },
  { valor: 'Automação', rotulo: 'Automação de processos' },
  { valor: 'Locação de Equipamento', rotulo: 'Locação de equipamento' },
  { valor: 'Hora-Homem TI', rotulo: 'Hora-homem em TI' },
  { valor: 'Suporte de TI', rotulo: 'Suporte de TI (atendimento geral)' },
  { valor: 'Manutenção de Equipamentos', rotulo: 'Manutenção de equipamentos' },
  { valor: 'Desenvolvimento de Soluções', rotulo: 'Desenvolvimento de soluções' },
  { valor: 'Automações', rotulo: 'Automações' },
  { valor: 'Agentes Autônomos', rotulo: 'Agentes autônomos' },
]

const PASSOS = ['Equipamento', 'Problema', 'Confirmação'] as const

interface Props {
  aberto: boolean
  onFechar: () => void
  clienteNome: string
  clienteId?: string
  locacoesDoCliente: Locacao[]
  onEnviar: (entrada: EntradaChamado, anexos: File[]) => void
}

export default function BotAberturaChamado({
  aberto,
  onFechar,
  clienteNome,
  clienteId,
  locacoesDoCliente,
  onEnviar,
}: Props) {
  const { chamados, clientes } = useAppData()
  const idAnexos = useId()
  const [passo, setPasso] = useState(0)
  const [equipamento, setEquipamento] = useState('')
  const [tipo, setTipo] = useState<TipoChamado>('Suporte N1')
  const [descricao, setDescricao] = useState('')
  const [prazoHoras, setPrazoHoras] = useState<number | undefined>(undefined)
  const [anexos, setAnexos] = useState<File[]>([])
  const [resultado, setResultado] = useState<ReturnType<typeof classificarChamado> | null>(null)
  const tipoProjeto = isTipoProjeto(tipo)

  const equipamentosAtivos = useMemo(
    () => locacoesDoCliente.filter((l) => l.status !== 'Encerrado'),
    [locacoesDoCliente],
  )

  const reiniciar = () => {
    setPasso(0)
    setEquipamento('')
    setTipo('Suporte N1')
    setDescricao('')
    setPrazoHoras(undefined)
    setAnexos([])
    setResultado(null)
  }

  const fechar = () => {
    reiniciar()
    onFechar()
  }

  const avancarParaConfirmacao = () => {
    const entrada: EntradaChamado = {
      clienteNome,
      clienteId,
      tipo,
      descricao,
      equipamento: equipamento || undefined,
      prazoHoras: tipoProjeto ? prazoHoras : undefined,
    }
    const res = classificarChamado(entrada, {
      clientes,
      locacoes: locacoesDoCliente,
      chamadosExistentes: chamados,
      agora: hoje(),
    })
    setResultado(res)
    setPasso(2)
  }

  const enviar = () => {
    onEnviar(
      {
        clienteNome,
        clienteId,
        tipo,
        descricao,
        equipamento: equipamento || undefined,
        prazoHoras: tipoProjeto ? prazoHoras : undefined,
      },
      anexos,
    )
    fechar()
  }

  // Mesma validação do formulário interno (FormNovoChamado): aceita jpg/png/pdf
  // até 20 MB e rejeita o resto com toast — nada entra se o banco não aceita.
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

  const podeAvancar =
    (passo === 0 && equipamento) ||
    (passo === 1 && descricao.trim().length >= 5 && (!tipoProjeto || prazoHoras))

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-blue-600" />
            Assistente de abertura de chamado
          </DialogTitle>
          <DialogDescription>
            Vou te fazer algumas perguntas e aplicar a classificação automática.
          </DialogDescription>
        </DialogHeader>

        {/* Indicador de passo */}
        <ol className="flex items-center gap-2 mb-2" aria-label="Progresso do assistente">
          {PASSOS.map((p, i) => (
            <li
              key={p}
              className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                i === passo
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : i < passo
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {i + 1}. {p}
              {i < passo && <CheckCircle2 className="w-3 h-3 inline ml-1" aria-hidden />}
            </li>
          ))}
        </ol>

        {/* Passo 1: equipamento */}
        {passo === 0 && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              Qual equipamento está com problema?
            </p>
            {equipamentosAtivos.length > 0 ? (
              <>
                <Label htmlFor="bot-equipamento" className="sr-only">
                  Equipamento
                </Label>
                <Select value={equipamento} onValueChange={setEquipamento}>
                  <SelectTrigger id="bot-equipamento">
                    <SelectValue placeholder="Escolha o equipamento" />
                  </SelectTrigger>
                  <SelectContent>
                    {equipamentosAtivos.map((l) => (
                      <SelectItem key={l.id} value={l.equipamento}>
                        {l.equipamento} · {fmtBRL(l.valorMensal)}/mês
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            ) : (
              <>
                <Label htmlFor="bot-equipamento-livre">Equipamento</Label>
                <Input
                  id="bot-equipamento-livre"
                  value={equipamento}
                  onChange={(e) => setEquipamento(e.target.value)}
                  placeholder="Descreva o equipamento (ex.: Notebook Dell)"
                />
              </>
            )}
          </div>
        )}

        {/* Passo 2: problema */}
        {passo === 1 && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-800">Qual o problema?</p>
            <div className="space-y-1.5">
              <Label htmlFor="bot-tipo">Tipo de solicitação</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as TipoChamado)}>
                <SelectTrigger id="bot-tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_PORTAL.map((t) => (
                    <SelectItem key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bot-descricao">Descreva o que está acontecendo *</Label>
              <Input
                id="bot-descricao"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex.: a impressora não liga e as etiquetas saem cortadas"
              />
            </div>
            {/* Anexos reais (fotos e documentos) — mesmo mecanismo da central
                interna: upload no campo file `anexos` ao gravar o chamado. */}
            <div className="space-y-1.5">
              <Label htmlFor={idAnexos}>Anexos (fotos ou PDF, máx. 20 MB cada)</Label>
              <label
                className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 transition-colors"
                htmlFor={idAnexos}
              >
                <Paperclip className="w-4 h-4" aria-hidden />
                <span>Adicionar print, foto ou documento</span>
              </label>
              <input
                id={idAnexos}
                type="file"
                className="sr-only"
                accept={ANEXOS_ACEITOS}
                multiple
                onChange={(e) => receberAnexos(e.target.files)}
              />
              <p className="text-[11px] text-slate-400">
                Formatos aceitos: PDF, JPG e PNG · até 20 MB por arquivo · até 10 arquivos.
              </p>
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
                        <X className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {tipoProjeto && (
              <div className="space-y-1.5">
                <Label htmlFor="bot-prazo">Prazo desejado</Label>
                <Select
                  value={prazoHoras ? String(prazoHoras) : ''}
                  onValueChange={(v) => setPrazoHoras(Number(v))}
                >
                  <SelectTrigger id="bot-prazo">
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
        )}

        {/* Passo 3: classificação automática aplicada */}
        {passo === 2 && resultado && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
              <Wand2 className="w-4 h-4 text-blue-600" />
              Classificação automática aplicada
            </p>
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 space-y-1.5">
              <p className="text-sm text-slate-700">
                Prioridade <strong>{resultado.prioridade}</strong> · SLA{' '}
                <strong>{resultado.slaHoras}h</strong>
                {resultado.escalonar && (
                  <span className="text-amber-700 font-semibold"> · escalona automático</span>
                )}
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-xs text-slate-600">
                {resultado.motivos.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-slate-500">
              Ao confirmar, o chamado entra na Central de Chamados e na fila inteligente da equipe.
            </p>
            {anexos.length > 0 && (
              <p className="text-xs text-slate-600">
                <Paperclip className="mr-1 inline w-3.5 h-3.5 -mt-0.5" aria-hidden />
                {anexos.length} arquivo{anexos.length > 1 ? 's' : ''} anexo
                {anexos.length > 1 ? 's' : ''} será{anexos.length > 1 ? 'ão' : ''} enviado
                {anexos.length > 1 ? 's' : ''} com o chamado.
              </p>
            )}
          </div>
        )}

        {/* Navegação */}
        <div className="flex items-center justify-between pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => (passo === 0 ? fechar() : setPasso(passo - 1))}
          >
            <ChevronLeft className="w-4 h-4 mr-1" />
            {passo === 0 ? 'Cancelar' : 'Voltar'}
          </Button>
          <div className="flex items-center gap-2">
            {passo === 0 && (
              <Button
                type="button"
                size="sm"
                className="bg-blue-600 hover:bg-blue-700"
                disabled={!equipamento}
                onClick={() => setPasso(1)}
              >
                <Send className="w-4 h-4 mr-1.5" /> Avançar
              </Button>
            )}
            {passo === 1 && (
              <Button
                type="button"
                size="sm"
                className="bg-blue-600 hover:bg-blue-700"
                disabled={!podeAvancar}
                onClick={avancarParaConfirmacao}
              >
                <Wand2 className="w-4 h-4 mr-1.5" /> Aplicar classificação
              </Button>
            )}
            {passo === 2 && (
              <Button
                type="button"
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700"
                onClick={enviar}
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" /> Confirmar abertura
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
