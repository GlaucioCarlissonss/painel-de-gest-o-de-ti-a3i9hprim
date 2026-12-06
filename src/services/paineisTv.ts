// Cliente das rotas do hook paineis_tv.pb.js (Skip Cloud / PocketBase).
// Chamadas SEMPRE via pb.send (o SPA não proxia /backend/v1 — fetch relativo
// cairia no próprio host do app e daria 404). Regras de acesso ficam no hook:
// rotas admin exigem perfil admin logado; a rota de exibição é pública por token.
import pb from '@/lib/pocketbase/client'
import { fetchFiliais } from '@/services/pbData'

/** Blocos válidos que o hook aceita (ordem = ordem de exibição na TV). */
export const BLOCOS_VALIDOS = [
  'atendimento',
  'sla',
  'locacoes',
  'avisos',
  'financeiro',
  'filiais',
] as const

export type BlocoTv = (typeof BLOCOS_VALIDOS)[number]

export const ROTULO_BLOCO: Record<BlocoTv, string> = {
  atendimento: 'Chamados por status',
  sla: 'SLA em risco',
  locacoes: 'Locações vencendo',
  avisos: 'Avisos',
  financeiro: 'Títulos abertos',
  filiais: 'Filiais',
}

/** Um slide do carrossel (formato BI Bitrix24) configurado pelo admin. */
export interface SlideTv {
  /** Bloco exibido no slide. */
  bloco: BlocoTv
  /** Filiais marcadas para o slide (só do bloco "filiais"); vazio = todas. */
  filiaisSelecionadas: string[]
  /** Tempo de exibição do slide em segundos (default = intervalo global). */
  tempoSegundos: number
  /** Posição no carrossel (0-based; derivado da ordem da lista ao salvar). */
  ordem: number
  /** Slide entra ou não na exibição. */
  ativo: boolean
}

export interface PainelTv {
  id: string
  nome: string
  filial: string
  blocos: BlocoTv[]
  /** Carrossel configurado (vazio em painéis antigos = deriva de blocos). */
  slides?: SlideTv[]
  intervaloSegundos: number
  ativo: boolean
  token: string
  ultimoAcesso: string | null
  avisos?: string
  rodape?: string
  created?: string
}

export interface PainelTvEntrada {
  nome: string
  filial?: string
  blocos?: BlocoTv[]
  /** Carrossel de slides (quando enviado, substitui o do painel). */
  slides?: SlideTv[]
  intervaloSegundos: number
  ativo: boolean
  avisos?: string
  rodape?: string
}

export interface ChamadoRisco {
  numero: string
  cliente: string
  tipo: string
  prioridade: string
  estado: 'vencido' | 'proximo'
  restanteMin: number
}

export interface LocacaoAlerta {
  cliente: string
  equipamento: string
  dataFim: string
  status: string
  diasRestantes: number
}

export interface FilialTv {
  nome: string
  cidade: string
  estado: string
  status: string
  chamadosAbertos: number
  /** % de chamados encerrados da filial resolvidos dentro do prazo (0–100). */
  slaPercentual: number
  /** Total de chamados encerrados considerados no cálculo do SLA. */
  slaTotal: number
  /** Quantos desses foram cumpridos no prazo. */
  slaNoPrazo: number
  /** Semáforo calculado: >=90 ok, 70–89 atencao, <70 critico. */
  slaSemaforo: 'ok' | 'atencao' | 'critico'
}

export interface TituloAberto {
  tipo: string
  descricao: string
  parte: string
  valor: number
  vencimento: string
  status: string
}

export interface ExibicaoTv {
  painel: {
    id: string
    nome: string
    filial: string
    blocos: BlocoTv[]
    slides?: SlideTv[]
    /** Carrossel efetivo já resolvido pelo backend (ordem/tempo/filiais). */
    carrossel?: { bloco: BlocoTv; tempoSegundos: number; filiaisSelecionadas: string[] }[]
    intervaloSegundos: number
    ativo: boolean
    avisos: string
    rodape: string
  }
  dados: {
    contagensPorStatus: Record<string, number>
    emRisco: ChamadoRisco[]
    locacoesAlerta: LocacaoAlerta[]
    filiais: FilialTv[]
    titulosAbertos: TituloAberto[]
    geradoEm: string
  }
}

/** Lista de nomes de filiais disponíveis para o seletor de filas dos slides. */
export async function listarFiliaisDisponiveis(): Promise<string[]> {
  try {
    const filiais = await fetchFiliais()
    return filiais.map((f) => f.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  } catch {
    return []
  }
}

/** Traduz erros do backend para mensagens claras em português. */
function traduzErro(e: unknown, fallback: string): Error {
  const msg =
    e instanceof Error && e.message ? e.message : typeof e === 'string' ? e : 'erro desconhecido'
  if (/401|autenticado|session|token/i.test(msg) && /admin/i.test(msg))
    return new Error('Acesso restrito: entre como Admin/Gestor.')
  return new Error(`${fallback}: ${msg}`)
}

/** Lista todos os painéis (rota admin — exige login de perfil admin). */
export async function listarPaineis(): Promise<PainelTv[]> {
  try {
    const res = await pb.send('/backend/v1/paineis-tv', { method: 'GET' })
    return (res?.paineis ?? []) as PainelTv[]
  } catch (e) {
    throw traduzErro(e, 'Não foi possível listar os painéis')
  }
}

/** Cria um painel novo (o hook gera o token aleatório de 32 caracteres). */
export async function criarPainel(dados: PainelTvEntrada): Promise<PainelTv> {
  try {
    const res = await pb.send('/backend/v1/paineis-tv', {
      method: 'POST',
      body: dados,
    })
    return res.painel as PainelTv
  } catch (e) {
    throw traduzErro(e, 'Não foi possível criar o painel')
  }
}

/** Salva alterações de um painel existente (parcial — só os campos enviados). */
export async function editarPainel(id: string, dados: Partial<PainelTvEntrada>): Promise<PainelTv> {
  try {
    const res = await pb.send(`/backend/v1/paineis-tv/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: dados,
    })
    return res.painel as PainelTv
  } catch (e) {
    throw traduzErro(e, 'Não foi possível salvar o painel')
  }
}

/** Exclui o painel. */
export async function excluirPainel(id: string): Promise<void> {
  try {
    await pb.send(`/backend/v1/paineis-tv/${encodeURIComponent(id)}`, { method: 'DELETE' })
  } catch (e) {
    throw traduzErro(e, 'Não foi possível excluir o painel')
  }
}

/** Regenera o token de exibição (invalida a URL /tv?t= antiga). */
export async function regenerarToken(id: string): Promise<PainelTv> {
  try {
    const res = await pb.send(`/backend/v1/paineis-tv/${encodeURIComponent(id)}/token`, {
      method: 'POST',
      body: {},
    })
    return res.painel as PainelTv
  } catch (e) {
    throw traduzErro(e, 'Não foi possível regenerar o token')
  }
}

/**
 * Busca pública de exibição por token (sem login). Token especial "padrao"
 * devolve o primeiro painel ativo — usado pela tela /tv sem ?t=.
 */
export async function exibirPainel(token: string): Promise<ExibicaoTv> {
  try {
    return (await pb.send(`/backend/v1/paineis-tv/exibir/${encodeURIComponent(token)}`, {
      method: 'GET',
    })) as ExibicaoTv
  } catch (e) {
    throw new Error(
      e instanceof Error && e.message ? e.message : 'Não foi possível carregar o painel de TV.',
    )
  }
}
