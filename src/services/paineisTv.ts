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
  'metricas_sla',
  'locacoes',
  'avisos',
  'financeiro',
  'filiais',
] as const

export type BlocoTv = (typeof BLOCOS_VALIDOS)[number]

export const ROTULO_BLOCO: Record<BlocoTv, string> = {
  atendimento: 'Chamados por status',
  sla: 'SLA em risco',
  metricas_sla: 'Métricas de SLA',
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

/** Cores default do painel (identidade IARX — backfill da migração 1750000028). */
export const COR_FUNDO_PADRAO = '#0B1220'
export const COR_PRIMARIA_PADRAO = '#4A7EB5'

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
  /** Cor de acento em hex #RRGGBB (null = painel antigo, usar default). */
  corPrimaria?: string | null
  /** Cor de fundo em hex #RRGGBB (null = painel antigo, usar default). */
  corFundo?: string | null
  /** Nome do arquivo da logo na coleção (null = sem logo personalizada). */
  logo?: string | null
  /** URL pública da logo em /api/files/... (null = sem logo). */
  logoUrl?: string | null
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
  /** Cor de acento hex validada (só enviada quando definida). */
  corPrimaria?: string
  /** Cor de fundo hex validada (só enviada quando definida). */
  corFundo?: string
  /** Arquivo de logo selecionado (JPG/PNG/SVG, máx 2 MB) — via multipart. */
  logo?: File | null
  /** Marca remoção da logo gravada (limpa o campo no backend). */
  removerLogo?: boolean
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

/** Métricas consolidadas de SLA (bloco "metricas_sla" na rota /exibir). */
export interface MetricasSlaTv {
  /** Chamados encerrados considerados no cálculo do SLA global. */
  totalEncerrados: number
  /** Desses, quantos foram resolvidos/fechados dentro do prazo. */
  encerradosNoPrazo: number
  /** % cumprido global (100 quando não há encerrados ainda). */
  slaPercentual: number
  /** Semáforo do bloco Filiais: >=90 ok, 70–89 atencao, <70 critico. */
  semaforo: 'ok' | 'atencao' | 'critico'
  /** Chamados abertos vencidos ou dentro da janela de risco (20% do SLA). */
  emRisco: number
  /** Chamados abertos com prazo estourado. */
  vencidos: number
  /** Média (resolvido − abertura) dos encerrados datados na timeline, em min. */
  tempoMedioResolucaoMin: number | null
  /**
   * Aditivo: SLA cumprido discriminado por tipo de chamado, ordenado do pior
   * para o melhor (mesma régua de semáforo do global). Pode não existir em
   * resposta de backend antigo — o slide cai no global quando ausente.
   */
  porTipo?: SlaPorTipoTv[]
}

/** SLA cumprido de um tipo de chamado (entrada de "metricasSla.porTipo"). */
export interface SlaPorTipoTv {
  tipo: string
  slaPercentual: number
  slaTotal: number
  slaNoPrazo: number
  slaSemaforo: 'ok' | 'atencao' | 'critico'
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
    /** Cor de acento hex (null = painel antigo → default IARX). */
    corPrimaria?: string | null
    /** Cor de fundo hex (null = painel antigo → default IARX). */
    corFundo?: string | null
    /** Nome do arquivo de logo gravado (null = sem logo). */
    logo?: string | null
    /** URL pública da logo em /api/files/... (null = sem logo). */
    logoUrl?: string | null
  }
  dados: {
    contagensPorStatus: Record<string, number>
    emRisco: ChamadoRisco[]
    /** Aditivo: presente na resposta desde o bloco "metricas_sla". */
    metricasSla?: MetricasSlaTv
    locacoesAlerta: LocacaoAlerta[]
    filiais: FilialTv[]
    titulosAbertos: TituloAberto[]
    geradoEm: string
  }
}

const LIMITE_LOGO_MB = 2

/** Aceita JPG/PNG/SVG até 2 MB (mesma regra do campo file da migração). */
export function motivoRejeicaoLogo(arquivo: File): string | null {
  const okTipo = /image\/(jpeg|jpg|png|svg\+xml)/i.test(arquivo.type)
  if (!okTipo) return 'Formato não suportado: use JPG, PNG ou SVG.'
  if (arquivo.size > LIMITE_LOGO_MB * 1024 * 1024) return 'Imagem muito grande: o máximo é 2 MB.'
  return null
}

/** Normaliza hex #RRGGBB aceito pelo backend; null quando inválido. */
export function hexValidoTv(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null
  const limpo = v.trim()
  return /^#[0-9a-fA-F]{6}$/.test(limpo) ? limpo.toUpperCase() : null
}

/** Cor de acento do painel com fallback IARX (retrocompatibilidade). */
export function corPrimariaDe(painel?: { corPrimaria?: string | null } | null): string {
  return hexValidoTv(painel?.corPrimaria) ?? COR_PRIMARIA_PADRAO
}

/** Cor de fundo do painel com fallback IARX (retrocompatibilidade). */
export function corFundoDe(painel?: { corFundo?: string | null } | null): string {
  return hexValidoTv(painel?.corFundo) ?? COR_FUNDO_PADRAO
}

/**
 * Corpo da chamada de criar/editar: multipart/form-data quando há arquivo de
 * logo (mesmo mecanismo dos anexos de locações), JSON puro caso contrário.
 * Campos visuais só entram quando definidos — painéis antigos nunca recebem
 * vazio por engano.
 */
function corpoPainel(dados: PainelTvEntrada | Partial<PainelTvEntrada>): {
  body: FormData | Partial<PainelTvEntrada>
} {
  if (!(dados.logo instanceof File)) return { body: dados }
  const fd = new FormData()
  const anexar = (campo: string, valor: unknown) => {
    if (valor === undefined || valor === null) return
    if (Array.isArray(valor)) {
      fd.append(campo, JSON.stringify(valor))
      return
    }
    if (typeof valor === 'object') {
      fd.append(campo, JSON.stringify(valor))
      return
    }
    fd.append(campo, String(valor))
  }
  anexar('nome', dados.nome)
  anexar('filial', dados.filial)
  anexar('blocos', dados.blocos)
  anexar('slides', dados.slides)
  anexar('intervaloSegundos', dados.intervaloSegundos)
  anexar('ativo', dados.ativo)
  anexar('avisos', dados.avisos)
  anexar('rodape', dados.rodape)
  anexar('corPrimaria', dados.corPrimaria)
  anexar('corFundo', dados.corFundo)
  anexar('removerLogo', dados.removerLogo)
  fd.append('logo', dados.logo, dados.logo.name)
  return { body: fd }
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
      ...corpoPainel(dados),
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
      ...corpoPainel(dados),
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
