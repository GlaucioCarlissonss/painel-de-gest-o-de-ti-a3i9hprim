// Gerenciador admin de Painéis de TV (rota /admin/paineis-tv, perfil admin).
// Consome as rotas admin do hook paineis_tv.pb.js via src/services/paineisTv.ts
// (pb.send): listar, criar, editar, excluir, regenerar token e copiar a URL
// pública de exibição /tv?t=TOKEN.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  MonitorPlay,
  Plus,
  Copy,
  Check,
  KeyRound,
  Trash2,
  Pencil,
  Loader2,
  RefreshCw,
  Tv,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useToast } from '@/hooks/use-toast'
import {
  listarPaineis,
  criarPainel,
  editarPainel,
  excluirPainel,
  regenerarToken,
  listarFiliaisDisponiveis,
  motivoRejeicaoLogo,
  BLOCOS_VALIDOS,
  ROTULO_BLOCO,
  COR_PRIMARIA_PADRAO,
  COR_FUNDO_PADRAO,
  type PainelTv,
  type BlocoTv,
  type SlideTv,
} from '@/services/paineisTv'
import { hexValidoTv } from '@/lib/tvCores'
import { cn } from '@/lib/utils'

const INTERVALOS = [10, 15, 30, 60] as const
const TEMPO_MIN = 5
const TEMPO_MAX = 600
const TEMPO_PADRAO = 15

/** Linha editável do carrossel: um slide por bloco, com tempo próprio. */
interface LinhaSlide {
  bloco: BlocoTv
  ativo: boolean
  tempoSegundos: number
  filiaisSelecionadas: string[]
}

interface FormPainel {
  nome: string
  filial: string
  slides: LinhaSlide[]
  intervaloSegundos: number
  ativo: boolean
  avisos: string
  rodape: string
  /** Cor de acento em hex #RRGGBB (personalização visual do painel). */
  corPrimaria: string
  /** Cor de fundo em hex #RRGGBB (personalização visual do painel). */
  corFundo: string
  /** Logo existente (nome do arquivo) quando o painel já tem uma. */
  logoAtual: string | null
  /** URL de preview da logo existente (null = usa a identidade IARX). */
  logoAtualUrl: string | null
  /** Arquivo novo de logo selecionado (ainda não salvo). */
  logoNova: File | null
  /** Pré-visualização local do arquivo novo (URL.createObjectURL). */
  logoPreview: string | null
  /** Marca a remoção da logo gravada ao salvar. */
  removerLogo: boolean
}

/** Entrada digitada no campo de texto pode vir sem o "#" — normaliza. */
function hexDigitado(valor: string): string {
  const comHash = valor.trim().startsWith('#') ? valor.trim() : `#${valor.trim()}`
  return comHash.slice(0, 7).toUpperCase()
}

/** Limita o tempo de um slide ao intervalo aceito (5–600 s). */
function limitarTempo(valor: number): number {
  if (!Number.isFinite(valor)) return TEMPO_PADRAO
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(valor)))
}

/** Slides padrão para um painel novo (todos os blocos, tempo global). */
function slidesPadrao(intervalo: number): LinhaSlide[] {
  return BLOCOS_VALIDOS.map((b) => ({
    bloco: b,
    ativo: true,
    tempoSegundos: intervalo,
    filiaisSelecionadas: [],
  }))
}

/** Monta as linhas do editor a partir do painel (novo ou antigo). */
function slidesDePainel(p: PainelTv, intervalo: number): LinhaSlide[] {
  if (p.slides?.length) {
    const porBloco = new Map(p.slides.map((s) => [s.bloco, s]))
    // Lista TODOS os blocos para poder reativar os desligados.
    return BLOCOS_VALIDOS.map((b) => {
      const s = porBloco.get(b)
      return {
        bloco: b,
        ativo: s?.ativo ?? false,
        tempoSegundos: s?.tempoSegundos || intervalo,
        filiaisSelecionadas: s?.filiaisSelecionadas ?? [],
      }
    })
  }
  // Painel antigo (só "blocos" + intervalo global): um slide por bloco salvo.
  const antigos = p.blocos?.length ? p.blocos : BLOCOS_VALIDOS
  return BLOCOS_VALIDOS.map((b) => ({
    bloco: b,
    ativo: antigos.includes(b),
    tempoSegundos: intervalo,
    filiaisSelecionadas: [],
  }))
}

/** Resumo do carrossel para o cartão do painel na listagem. */
function resumoSlides(p: PainelTv): string {
  const slides = p.slides?.length
    ? p.slides.filter((s) => s.ativo)
    : (p.blocos ?? []).map(
        (b): SlideTv => ({
          bloco: b,
          filiaisSelecionadas: [],
          tempoSegundos: p.intervaloSegundos,
          ordem: 0,
          ativo: true,
        }),
      )
  if (!slides.length) return '—'
  return slides.map((s) => `${ROTULO_BLOCO[s.bloco]} ${s.tempoSegundos}s`).join(' → ')
}

const FORM_VAZIO: FormPainel = {
  nome: '',
  filial: '',
  slides: slidesPadrao(TEMPO_PADRAO),
  intervaloSegundos: TEMPO_PADRAO,
  ativo: true,
  avisos: '',
  rodape: 'Service Desk IARX · Gestão à Vista',
  corPrimaria: COR_PRIMARIA_PADRAO,
  corFundo: COR_FUNDO_PADRAO,
  logoAtual: null,
  logoAtualUrl: null,
  logoNova: null,
  logoPreview: null,
  removerLogo: false,
}

/** URL de exibição absoluta de um painel (para copiar e abrir). */
function urlDeExibicao(token: string): string {
  return `${window.location.origin}/tv?t=${encodeURIComponent(token)}`
}

export default function PaineisTvAdmin() {
  const navigate = useNavigate()
  const { toast } = useToast()
  // Nomes de filiais disponíveis para o seletor de "filas" do slide de filiais.
  const [filiaisDisponiveis, setFiliaisDisponiveis] = useState<string[]>([])
  const [paineis, setPaineis] = useState<PainelTv[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [copiado, setCopiado] = useState<string | null>(null)

  // Edição/criação
  const [editandoId, setEditandoId] = useState<string | null>(null) // null = novo
  const [form, setForm] = useState<FormPainel>(FORM_VAZIO)
  const [dialogAberto, setDialogAberto] = useState(false)
  const [excluindo, setExcluindo] = useState<PainelTv | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      setPaineis(await listarPaineis())
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar os painéis.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  useEffect(() => {
    // Carrega a lista de filiais (filas) uma vez, para o seletor do slide.
    void listarFiliaisDisponiveis().then(setFiliaisDisponiveis)
  }, [])

  const abrirNovo = () => {
    setEditandoId(null)
    setForm((f) => {
      if (f.logoPreview) URL.revokeObjectURL(f.logoPreview)
      return { ...FORM_VAZIO, slides: slidesPadrao(TEMPO_PADRAO) }
    })
  }

  const abrirEdicao = (p: PainelTv) => {
    setEditandoId(p.id)
    setForm({
      nome: p.nome,
      filial: p.filial ?? '',
      slides: slidesDePainel(p, p.intervaloSegundos || TEMPO_PADRAO),
      intervaloSegundos: INTERVALOS.includes(p.intervaloSegundos as (typeof INTERVALOS)[number])
        ? p.intervaloSegundos
        : 15,
      ativo: p.ativo,
      avisos: p.avisos ?? '',
      rodape: p.rodape ?? '',
      corPrimaria: hexValidoTv(p.corPrimaria) ?? COR_PRIMARIA_PADRAO,
      corFundo: hexValidoTv(p.corFundo) ?? COR_FUNDO_PADRAO,
      logoAtual: p.logo ?? null,
      logoAtualUrl: p.logoUrl ?? null,
      logoNova: null,
      logoPreview: null,
      removerLogo: false,
    })
    setDialogAberto(true)
  }

  /** Escolhe um arquivo de logo: valida tipo/tamanho e faz o preview local. */
  const escolherLogo = (arquivo: File | null) => {
    setForm((f) => {
      if (f.logoPreview) URL.revokeObjectURL(f.logoPreview)
      if (!arquivo) return { ...f, logoNova: null, logoPreview: null, removerLogo: false }
      const motivo = motivoRejeicaoLogo(arquivo)
      if (motivo) {
        toast({ title: motivo, variant: 'destructive' })
        return f
      }
      return {
        ...f,
        logoNova: arquivo,
        logoPreview: URL.createObjectURL(arquivo),
        removerLogo: false,
      }
    })
  }

  /** Marca remoção da logo gravada (a TV volta à identidade IARX). */
  const marcarRemoverLogo = () => {
    setForm((f) => {
      if (f.logoPreview) URL.revokeObjectURL(f.logoPreview)
      return { ...f, logoNova: null, logoPreview: null, removerLogo: true }
    })
  }

  const salvar = async () => {
    if (!form.nome.trim()) {
      toast({ title: 'Informe o nome do painel.', variant: 'destructive' })
      return
    }
    const ativos = form.slides.filter((s) => s.ativo)
    if (ativos.length === 0) {
      toast({ title: 'Ative ao menos um slide do carrossel.', variant: 'destructive' })
      return
    }
    // Cores: só envia hex válido (o hook ignora hex inválido e mantém o antigo).
    const corPrimaria = hexValidoTv(form.corPrimaria)
    const corFundo = hexValidoTv(form.corFundo)
    if (form.corPrimaria && !corPrimaria) {
      toast({ title: 'Cor primária inválida: use o formato #RRGGBB.', variant: 'destructive' })
      return
    }
    if (form.corFundo && !corFundo) {
      toast({ title: 'Cor de fundo inválida: use o formato #RRGGBB.', variant: 'destructive' })
      return
    }
    setSalvando(true)
    try {
      // Payload do carrossel: ordem = ordem da lista; tempo em segundos por slide.
      const slides: SlideTv[] = form.slides.map((s, i) => ({
        bloco: s.bloco,
        filiaisSelecionadas: s.filiaisSelecionadas,
        tempoSegundos: limitarTempo(s.tempoSegundos),
        ordem: i,
        ativo: s.ativo,
      }))
      const visuais = {
        corPrimaria: corPrimaria ?? undefined,
        corFundo: corFundo ?? undefined,
        // Envia logoNova quando um arquivo novo foi escolhido; removerLogo
        // marca a limpeza da logo gravada (a TV volta à identidade IARX).
        logo: form.logoNova ?? undefined,
        removerLogo: form.removerLogo || undefined,
      }
      if (editandoId) {
        await editarPainel(editandoId, { ...form, slides, ...visuais })
        toast({ title: 'Painel atualizado!' })
      } else {
        await criarPainel({ ...form, slides, ...visuais })
        toast({ title: 'Painel criado! Copie a URL de exibição para a TV.' })
      }
      if (form.logoPreview) URL.revokeObjectURL(form.logoPreview)
      setDialogAberto(false)
      await carregar()
    } catch (e) {
      toast({
        title: e instanceof Error ? e.message : 'Falha ao salvar o painel.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const alternarSlide = (b: BlocoTv, marcado: boolean) => {
    setForm((f) => ({
      ...f,
      slides: f.slides.map((s) => (s.bloco === b ? { ...s, ativo: marcado } : s)),
    }))
  }

  const moverSlide = (b: BlocoTv, direcao: -1 | 1) => {
    setForm((f) => {
      const lista = [...f.slides]
      const idx = lista.findIndex((s) => s.bloco === b)
      const alvo = idx + direcao
      if (idx < 0 || alvo < 0 || alvo >= lista.length) return f
      ;[lista[idx], lista[alvo]] = [lista[alvo], lista[idx]]
      return { ...f, slides: lista }
    })
  }

  const definirTempo = (b: BlocoTv, segundos: number) => {
    setForm((f) => ({
      ...f,
      slides: f.slides.map((s) => (s.bloco === b ? { ...s, tempoSegundos: segundos } : s)),
    }))
  }

  const alternarFilialDoSlide = (b: BlocoTv, nome: string, marcado: boolean) => {
    setForm((f) => ({
      ...f,
      slides: f.slides.map((s) =>
        s.bloco === b
          ? {
              ...s,
              filiaisSelecionadas: marcado
                ? [...s.filiaisSelecionadas, nome]
                : s.filiaisSelecionadas.filter((x) => x !== nome),
            }
          : s,
      ),
    }))
  }

  const copiarUrl = async (p: PainelTv) => {
    try {
      await navigator.clipboard.writeText(urlDeExibicao(p.token))
      setCopiado(p.id)
      window.setTimeout(() => setCopiado((c) => (c === p.id ? null : c)), 2000)
      toast({ title: 'URL de exibição copiada!' })
    } catch {
      toast({
        title: 'Não foi possível copiar automaticamente.',
        description: urlDeExibicao(p.token),
      })
    }
  }

  const regenerar = async (p: PainelTv) => {
    try {
      const atualizado = await regenerarToken(p.id)
      setPaineis((lista) => lista.map((x) => (x.id === p.id ? atualizado : x)))
      toast({
        title: 'Token regenerado!',
        description: 'A URL antiga parou de funcionar — copie e redistribua a nova.',
      })
    } catch (e) {
      toast({
        title: e instanceof Error ? e.message : 'Falha ao regenerar o token.',
        variant: 'destructive',
      })
    }
  }

  const confirmarExclusao = async () => {
    if (!excluindo) return
    try {
      await excluirPainel(excluindo.id)
      toast({ title: 'Painel excluído.' })
      await carregar()
    } catch (e) {
      toast({
        title: e instanceof Error ? e.message : 'Falha ao excluir o painel.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(null)
    }
  }

  return (
    <>
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <MonitorPlay className="h-8 w-8 text-iarx-azul-claro" aria-hidden />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Painéis de TV</h1>
              <p className="text-sm text-muted-foreground">
                Gestão à vista para TVs de recepção — cadastre painéis e copie a URL de exibição.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={carregar} disabled={carregando}>
              <RefreshCw className={cn('h-4 w-4', carregando && 'animate-spin')} aria-hidden />
              Atualizar
            </Button>
            <Button onClick={abrirNovo}>
              <Plus className="h-4 w-4" aria-hidden /> Novo painel
            </Button>
          </div>
        </div>

        {carregando ? (
          <div className="flex items-center justify-center gap-3 rounded-lg border py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Carregando painéis…
          </div>
        ) : erro ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
            {erro}
          </div>
        ) : paineis.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center text-muted-foreground">
            <Tv className="h-10 w-10 opacity-40" aria-hidden />
            <p>Nenhum painel cadastrado ainda. Crie o primeiro para exibir em uma TV.</p>
            <Button variant="outline" onClick={abrirNovo}>
              <Plus className="h-4 w-4" aria-hidden /> Criar painel
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {paineis.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border bg-card p-4 shadow-sm"
                aria-label={`Painel ${p.nome}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-bold">{p.nome}</h2>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
                          p.ativo
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-500/15 text-slate-500',
                        )}
                      >
                        {p.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                      {p.filial && (
                        <span className="text-xs text-muted-foreground">· {p.filial}</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Carrossel: {resumoSlides(p)} · Padrão: {p.intervaloSegundos}s
                    </p>
                    <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                      /tv?t={p.token}
                    </p>
                    {p.ultimoAcesso && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Último acesso pela TV: {p.ultimoAcesso.replace('T', ' ').slice(0, 16)}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => copiarUrl(p)}>
                      {copiado === p.id ? (
                        <Check className="h-4 w-4 text-emerald-600" aria-hidden />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden />
                      )}
                      Copiar URL
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/tv?t=${encodeURIComponent(p.token)}`)}
                    >
                      <Tv className="h-4 w-4" aria-hidden /> Pré-visualizar
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => regenerar(p)}>
                      <KeyRound className="h-4 w-4" aria-hidden /> Regenerar token
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => abrirEdicao(p)}>
                      <Pencil className="h-4 w-4" aria-hidden /> Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:bg-destructive/10"
                      onClick={() => setExcluindo(p)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden /> Excluir
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Diálogo criar/editar */}
      <Dialog open={dialogAberto} onOpenChange={setDialogAberto}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editandoId ? 'Editar painel' : 'Novo painel de TV'}</DialogTitle>
            <DialogDescription>
              Monte o carrossel: escolha quais blocos entram, a ordem e o tempo de exibição de cada
              slide. A URL de exibição é gerada automaticamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="painel-nome">Nome do painel *</Label>
              <Input
                id="painel-nome"
                value={form.nome}
                onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                placeholder="Ex.: Recepção Matriz SP"
                maxLength={80}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="painel-filial">Filial (opcional)</Label>
              <Input
                id="painel-filial"
                value={form.filial}
                onChange={(e) => setForm((f) => ({ ...f, filial: e.target.value }))}
                placeholder="Ex.: Matriz SP"
                maxLength={120}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label>Carrossel (ordem = exibição na TV)</Label>
              <div className="space-y-1.5 rounded-md border p-2">
                {form.slides.map((s) => {
                  const idx = form.slides.findIndex((x) => x.bloco === s.bloco)
                  const ehFiliais = s.bloco === 'filiais'
                  return (
                    <div key={s.bloco} className="rounded-md border bg-muted/20 p-2">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={`bloco-${s.bloco}`}
                          checked={s.ativo}
                          onCheckedChange={(v) => alternarSlide(s.bloco, v === true)}
                        />
                        <Label
                          htmlFor={`bloco-${s.bloco}`}
                          className={cn('flex-1 cursor-pointer text-sm', !s.ativo && 'opacity-60')}
                        >
                          {ROTULO_BLOCO[s.bloco]}
                        </Label>
                        {s.ativo && (
                          <span className="flex items-center gap-0.5">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label={`Subir slide ${ROTULO_BLOCO[s.bloco]}`}
                              disabled={idx === 0}
                              onClick={() => moverSlide(s.bloco, -1)}
                            >
                              <ChevronUp className="h-4 w-4" aria-hidden />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              aria-label={`Descer slide ${ROTULO_BLOCO[s.bloco]}`}
                              disabled={idx === form.slides.length - 1}
                              onClick={() => moverSlide(s.bloco, 1)}
                            >
                              <ChevronDown className="h-4 w-4" aria-hidden />
                            </Button>
                          </span>
                        )}
                      </div>
                      {s.ativo && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
                          <Label
                            htmlFor={`tempo-${s.bloco}`}
                            className="text-xs text-muted-foreground"
                          >
                            Tempo:
                          </Label>
                          <Input
                            id={`tempo-${s.bloco}`}
                            type="number"
                            inputMode="numeric"
                            min={TEMPO_MIN}
                            max={TEMPO_MAX}
                            value={s.tempoSegundos}
                            onChange={(e) => definirTempo(s.bloco, Number(e.target.value))}
                            className="h-8 w-24"
                          />
                          <span className="text-xs text-muted-foreground">segundos</span>
                        </div>
                      )}
                      {s.ativo && ehFiliais && (
                        <div className="mt-2 space-y-1.5 border-t pt-2">
                          <p className="text-xs text-muted-foreground">
                            Filiais exibidas (ninguém marcado = todas):
                          </p>
                          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                            {filiaisDisponiveis.map((nome) => (
                              <label
                                key={nome}
                                htmlFor={`filial-${s.bloco}-${nome}`}
                                className="flex cursor-pointer items-center gap-2 text-sm"
                              >
                                <Checkbox
                                  id={`filial-${s.bloco}-${nome}`}
                                  checked={s.filiaisSelecionadas.includes(nome)}
                                  onCheckedChange={(v) =>
                                    alternarFilialDoSlide(s.bloco, nome, v === true)
                                  }
                                />
                                {nome}
                              </label>
                            ))}
                          </div>
                          {filiaisDisponiveis.length === 0 && (
                            <p className="text-xs text-muted-foreground">
                              Nenhuma filial cadastrada — todas as cadastradas aparecerão na TV.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="painel-intervalo">Tempo padrão (slides sem tempo próprio)</Label>
              <select
                id="painel-intervalo"
                value={form.intervaloSegundos}
                onChange={(e) =>
                  setForm((f) => ({ ...f, intervaloSegundos: Number(e.target.value) }))
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              >
                {INTERVALOS.map((s) => (
                  <option key={s} value={s}>
                    {s} segundos
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="painel-avisos">Avisos (um por linha)</Label>
              <Textarea
                id="painel-avisos"
                value={form.avisos}
                onChange={(e) => setForm((f) => ({ ...f, avisos: e.target.value }))}
                placeholder={
                  'Ex.:\nTreinamento de SLA sexta-feira às 14h\nManutenção preventiva sábado'
                }
                rows={4}
                maxLength={2000}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="painel-rodape">Rodapé</Label>
              <Input
                id="painel-rodape"
                value={form.rodape}
                onChange={(e) => setForm((f) => ({ ...f, rodape: e.target.value }))}
                placeholder="Ex.: Service Desk IARX · Gestão à Vista"
                maxLength={300}
              />
            </div>
            {/* Seção Aparência: cores + logo personalizada do painel. */}
            <div className="space-y-3 rounded-md border p-3">
              <div>
                <p className="text-sm font-semibold">Aparência do painel</p>
                <p className="text-xs text-muted-foreground">
                  Personalize as cores e a logo exibidas na TV (padrão: identidade IARX).
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="painel-cor-primaria">Cor primária (títulos e destaques)</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Escolher cor primária"
                      value={hexValidoTv(form.corPrimaria) ?? COR_PRIMARIA_PADRAO}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, corPrimaria: e.target.value.toUpperCase() }))
                      }
                      className="h-9 w-12 cursor-pointer rounded border border-input bg-background p-1"
                    />
                    <Input
                      id="painel-cor-primaria"
                      value={form.corPrimaria}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, corPrimaria: hexDigitado(e.target.value) }))
                      }
                      placeholder="#4A7EB5"
                      maxLength={7}
                      autoComplete="off"
                      className="font-mono"
                      aria-invalid={!!form.corPrimaria && !hexValidoTv(form.corPrimaria)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">Formato hex #RRGGBB.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="painel-cor-fundo">Cor de fundo (fundo da TV)</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Escolher cor de fundo"
                      value={hexValidoTv(form.corFundo) ?? COR_FUNDO_PADRAO}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, corFundo: e.target.value.toUpperCase() }))
                      }
                      className="h-9 w-12 cursor-pointer rounded border border-input bg-background p-1"
                    />
                    <Input
                      id="painel-cor-fundo"
                      value={form.corFundo}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, corFundo: hexDigitado(e.target.value) }))
                      }
                      placeholder="#0B1220"
                      maxLength={7}
                      autoComplete="off"
                      className="font-mono"
                      aria-invalid={!!form.corFundo && !hexValidoTv(form.corFundo)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">Formato hex #RRGGBB.</p>
                </div>
              </div>
              <div className="space-y-2 border-t pt-3">
                <Label htmlFor="painel-logo">Logo do painel (JPG/PNG/SVG, máx. 2 MB)</Label>
                <input
                  id="painel-logo"
                  type="file"
                  accept="image/jpeg,image/png,image/svg+xml"
                  onChange={(e) => escolherLogo(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90"
                />
                {form.logoNova && form.logoPreview ? (
                  <div className="flex items-center gap-3 rounded-md border bg-muted/20 p-2">
                    <img
                      src={form.logoPreview}
                      alt="Pré-visualização da nova logo"
                      className="h-12 w-auto max-w-[160px] object-contain"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="truncate font-medium">{form.logoNova.name}</p>
                      <p className="text-muted-foreground">
                        {(form.logoNova.size / 1024).toFixed(0)} KB · será aplicada ao salvar
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => escolherLogo(null)}
                    >
                      Descartar
                    </Button>
                  </div>
                ) : form.logoAtual && !form.removerLogo ? (
                  <div className="flex items-center gap-3 rounded-md border bg-muted/20 p-2">
                    {form.logoAtualUrl && (
                      <img
                        src={form.logoAtualUrl}
                        alt="Logo atual do painel"
                        className="h-12 w-auto max-w-[160px] object-contain"
                      />
                    )}
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="truncate font-medium">{form.logoAtual}</p>
                      <p className="text-muted-foreground">Logo em uso neste painel</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:bg-destructive/10"
                      onClick={marcarRemoverLogo}
                    >
                      Remover logo
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {form.removerLogo
                      ? 'Logo marcada para remoção — a TV volta à identidade IARX padrão ao salvar.'
                      : 'Sem logo personalizada — a TV usa a identidade IARX padrão.'}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label htmlFor="painel-ativo">Painel ativo</Label>
                <p className="text-xs text-muted-foreground">
                  Painéis inativos não são exibidos na TV.
                </p>
              </div>
              <Switch
                id="painel-ativo"
                checked={form.ativo}
                onCheckedChange={(v) => setForm((f) => ({ ...f, ativo: v }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogAberto(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando}>
              {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {editandoId ? 'Salvar alterações' : 'Criar painel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação de exclusão */}
      <AlertDialog open={!!excluindo} onOpenChange={(aberto) => !aberto && setExcluindo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir painel “{excluindo?.nome}”?</AlertDialogTitle>
            <AlertDialogDescription>
              A URL de exibição desta TV parará de funcionar imediatamente. Esta ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault()
                void confirmarExclusao()
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
