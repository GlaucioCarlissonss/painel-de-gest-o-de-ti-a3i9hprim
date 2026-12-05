// Helpers do AppDataContext extraídos para manter o provider enxuto:
// status de locação por vencimento, patch de locação e persistência de chamado.
import pb from '@/lib/pocketbase/client'
import { toast } from 'sonner'
import { Chamado, Locacao } from '@/data/mockData'
import { parseDataBR } from '@/lib/regras'
import { hoje } from '@/lib/hoje'
import { mapChamado } from '@/services/pbData'
import { limparSessaoExpirada } from '@/state/errosGravacao'

/** Dados de uma locação ao criar/editar (mesma forma declarada no AppDataContext). */
interface NovaLocacao {
  cliente: string
  equipamento: string
  tipoEquipamento: Locacao['tipoEquipamento']
  dataInicio: string
  dataFim: string
  valorMensal: number
}

/** Recalcula o status da locação pela data de fim vs. hoje (data REAL do dia). */
export function statusPorVencimento(l: Locacao): Locacao['status'] {
  if (l.status === 'Encerrado') return 'Encerrado'
  const dias = (parseDataBR(l.dataFim).getTime() - hoje().getTime()) / 86_400_000
  return dias <= 7 ? 'Vencendo em 7 dias' : 'Ativo'
}

/** Converte dados parciais de locação em patch para a API do PocketBase. */
export function toRecord(dados: Partial<NovaLocacao>): Record<string, unknown> {
  const rec: Record<string, unknown> = {}
  if (dados.cliente !== undefined) rec.cliente = dados.cliente
  if (dados.equipamento !== undefined) rec.equipamento = dados.equipamento
  if (dados.tipoEquipamento !== undefined) rec.tipoEquipamento = dados.tipoEquipamento
  if (dados.dataInicio !== undefined) rec.dataInicio = dados.dataInicio
  if (dados.dataFim !== undefined) rec.dataFim = dados.dataFim
  if (dados.valorMensal !== undefined) rec.valorMensal = dados.valorMensal
  return rec
}

/** Grava o chamado (status, tipo, técnico e timeline JSON) e corrige o estado local. */
export function persistirChamado(
  chamado: Chamado,
  setChamados: React.Dispatch<React.SetStateAction<Chamado[]>>,
  setErro: (msg: string) => void,
) {
  pb.collection('chamados')
    .update(chamado.id, {
      status: chamado.status,
      tipo: chamado.tipo,
      tecnico: chamado.tecnico ?? '',
      timeline: JSON.stringify(chamado.timeline),
    })
    .then((rec) => {
      const gravado = mapChamado(rec as unknown as Record<string, unknown>)
      setChamados((prev) => prev.map((c) => (c.id === chamado.id ? gravado : c)))
      toast.success(`Chamado ${gravado.numero} atualizado.`, {
        description: `Status: ${gravado.status}${gravado.tecnico ? ` · ${gravado.tecnico}` : ''}`,
      })
    })
    .catch((e) => {
      console.error('Falha ao gravar chamado no banco:', e)
      setErro('Não foi possível gravar a alteração do chamado no banco.')
      // 401 → sessão limpa; o AuthContext avisa "Sessão expirada".
      if (limparSessaoExpirada(e)) return
      toast.error('Não foi possível gravar a alteração do chamado.', {
        description: 'Verifique a conexão e tente mover/atribuir novamente.',
      })
    })
}
