// Camada de serviços PocketBase (Skip Cloud): busca e mapeamento das coleções
// do banco para os tipos que as telas já consomem (src/data/mockData, gestaoData).
// Datas de locações/títulos trafegam como dd/mm/aaaa — o banco guarda exatamente
// esse formato, então a conversão é identidade. Datas de chamado (aberturaISO /
// prazoISO) são texto ISO sem Z, também no formato que o app já consome.
// Campos JSON (timeline, especialidades) podem chegar como array já decodificado
// ou como string — o parser defensivo cobre os dois casos.
import pb from '@/lib/pocketbase/client'
import type {
  Chamado,
  Cliente,
  EventoTimeline,
  Locacao,
  PrioridadeChamado,
  StatusChamado,
  StatusLocacao,
  Tecnico,
  TipoChamado,
  TipoEquipamento,
} from '@/data/mockData'
import type {
  Filial,
  StatusFilial,
  StatusTitulo,
  TituloPagar,
  TituloReceber,
} from '@/data/gestaoData'
import { nomesDeAnexos } from '@/services/anexos'

/* ----------------------------- helpers internos ----------------------------- */

function parseJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[]
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value)
      return Array.isArray(parsed) ? (parsed as T[]) : []
    } catch {
      return []
    }
  }
  return []
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' && v ? v : fallback)
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && !Number.isNaN(v) ? v : fallback)

const TIPOS_CHAMADO: TipoChamado[] = [
  'Suporte N1',
  'Suporte N2',
  'Implementação',
  'Projeto de Infra',
  'Dados',
  'Automação',
  'Locação de Equipamento',
  'Hora-Homem TI',
  'Suporte de TI',
  'Manutenção de Equipamentos',
  'Desenvolvimento de Soluções',
  'Automações',
  'Agentes Autônomos',
]
const TIPOS_EQUIPAMENTO: TipoEquipamento[] = [
  'Impressora Laser',
  'Impressora Térmica',
  'Notebook',
  'Computador Desktop',
  'Tablet / Mobile',
]
const STATUS_CHAMADO: StatusChamado[] = [
  'Aberto',
  'Em Atendimento',
  'Escalonado',
  'Resolvido',
  'Fechado',
]
const STATUS_LOCACAO: StatusLocacao[] = ['Ativo', 'Vencendo em 7 dias', 'Encerrado']
const STATUS_TITULO: StatusTitulo[] = ['Pago', 'Pendente', 'Vencido']
const STATUS_FILIAL: StatusFilial[] = ['ok', 'risco', 'critico']

function enumerar<T extends string>(valor: unknown, validos: T[], fallback: T): T {
  return validos.includes(valor as T) ? (valor as T) : fallback
}

/* ------------------------------- mapeadores -------------------------------- */

export function mapTimeline(raw: unknown): EventoTimeline[] {
  return parseJsonArray<Record<string, unknown>>(raw).map((ev, i) => ({
    id: str(ev.id, `ev-${i}`),
    dataHora: str(ev.dataHora, new Date().toISOString()),
    autor: str(ev.autor, 'Sistema'),
    descricao: str(ev.descricao, ''),
    tipo: enumerar<EventoTimeline['tipo']>(
      ev.tipo,
      ['abertura', 'atualizacao', 'escalonamento', 'designacao', 'resolucao', 'fechamento'],
      'atualizacao',
    ),
  }))
}

export function mapLocacao(rec: Record<string, unknown>): Locacao {
  return {
    id: str(rec.id),
    cliente: str(rec.cliente),
    equipamento: str(rec.equipamento),
    tipoEquipamento: enumerar(rec.tipoEquipamento, TIPOS_EQUIPAMENTO, 'Notebook'),
    dataInicio: str(rec.dataInicio),
    dataFim: str(rec.dataFim),
    status: enumerar(rec.status, STATUS_LOCACAO, 'Ativo'),
    valorMensal: num(rec.valorMensal),
    // Anexos gravados (campo file[]): preservados para links de download na UI.
    anexos: nomesDeAnexos(rec.anexos),
  }
}

export function mapChamado(rec: Record<string, unknown>): Chamado {
  return {
    id: str(rec.id),
    numero: str(rec.numero),
    cliente: str(rec.cliente),
    clienteId: str(rec.clienteId) || undefined,
    equipamento: str(rec.equipamento) || undefined,
    tipo: enumerar(rec.tipo, TIPOS_CHAMADO, 'Suporte N1'),
    prioridade: enumerar(
      rec.prioridade,
      ['Alta', 'Média', 'Baixa'] as PrioridadeChamado[],
      'Média',
    ),
    status: enumerar(rec.status, STATUS_CHAMADO, 'Aberto'),
    aberturaISO: str(rec.aberturaISO, new Date().toISOString()),
    slaHoras: num(rec.slaHoras, 24),
    prazoISO: str(rec.prazoISO),
    descricao: str(rec.descricao) || undefined,
    tecnico: str(rec.tecnico) || undefined,
    timeline: mapTimeline(rec.timeline),
    abertoViaPortal: rec.abertoViaPortal === true,
    // Anexos gravados (campo file[]): preservados para links de download na UI.
    anexos: nomesDeAnexos(rec.anexos),
  }
}

export function mapTecnico(rec: Record<string, unknown>): Tecnico {
  const nivel = enumerar<Tecnico['nivel']>(rec.nivel, ['N1', 'N2', 'Gestor'], 'N1')
  const nome = str(rec.nome)
  return {
    id: str(rec.id),
    nome,
    iniciais: str(rec.iniciais, nome.slice(0, 2).toUpperCase()),
    nivel,
    especialidades: parseJsonArray<TipoChamado>(rec.especialidades).filter((t) =>
      TIPOS_CHAMADO.includes(t),
    ),
    disponivel: rec.disponivel === true,
  }
}

export function mapCliente(rec: Record<string, unknown>): Cliente {
  return {
    id: str(rec.id) || undefined,
    nome: str(rec.nome),
    segmento: str(rec.segmento),
    contrato: enumerar(rec.contrato, ['enterprise', 'padrao'] as Cliente['contrato'][], 'padrao'),
    critico: rec.critico === true,
  }
}

export function mapFilial(rec: Record<string, unknown>): Filial {
  return {
    id: str(rec.id),
    nome: str(rec.nome),
    cidade: str(rec.cidade),
    estado: str(rec.estado),
    latitude: num(rec.latitude),
    longitude: num(rec.longitude),
    status: enumerar(rec.status, STATUS_FILIAL, 'ok'),
    equipamentosLocados: num(rec.equipamentosLocados),
    chamadosAbertos: num(rec.chamadosAbertos),
    tecnicoResponsavel: str(rec.tecnicoResponsavel, '—'),
    cliente: str(rec.cliente),
  }
}

export interface TitulosDoBanco {
  pagar: TituloPagar[]
  receber: TituloReceber[]
}

export function mapTitulos(records: Record<string, unknown>[]): TitulosDoBanco {
  const pagar: TituloPagar[] = []
  const receber: TituloReceber[] = []
  for (const rec of records) {
    const status = enumerar(rec.status, STATUS_TITULO, 'Pendente')
    const base = {
      id: str(rec.id),
      descricao: str(rec.descricao),
      categoria: str(rec.categoria),
      valor: num(rec.valor),
      vencimento: str(rec.vencimento),
      status,
      locacaoVinculada: str(rec.locacaoVinculada) || undefined,
    }
    if (rec.tipo === 'pagar') {
      pagar.push({ ...base, fornecedor: str(rec.parte) })
    } else {
      receber.push({
        ...base,
        cliente: str(rec.parte),
        chamadoVinculado: str(rec.chamadoVinculado) || undefined,
      })
    }
  }
  return { pagar, receber }
}

/* --------------------------------- fetches --------------------------------- */

async function listaColecao(colecao: string, sort: string): Promise<Record<string, unknown>[]> {
  const records = await pb.collection(colecao).getFullList({ sort, requestKey: null })
  return records as unknown as Record<string, unknown>[]
}

export async function fetchLocacoes(): Promise<Locacao[]> {
  const records = await listaColecao('locacoes', '-created')
  return records.map(mapLocacao)
}

export async function fetchChamados(): Promise<Chamado[]> {
  const records = await listaColecao('chamados', '-aberturaISO')
  return records.map(mapChamado)
}

export async function fetchTecnicos(): Promise<Tecnico[]> {
  const records = await listaColecao('tecnicos', 'nome')
  return records.map(mapTecnico)
}

export async function fetchClientes(): Promise<Cliente[]> {
  const records = await listaColecao('clientes', 'nome')
  return records.map(mapCliente)
}

export async function fetchFiliais(): Promise<Filial[]> {
  const records = await listaColecao('filiais', 'nome')
  return records.map(mapFilial)
}

export async function fetchTitulos(): Promise<TitulosDoBanco> {
  const records = await listaColecao('titulos', 'vencimento')
  return mapTitulos(records)
}
