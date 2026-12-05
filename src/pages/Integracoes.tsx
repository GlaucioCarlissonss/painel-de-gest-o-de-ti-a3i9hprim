// Tela do Módulo de Integração API — chaves de acesso externas (N8N etc.) e
// log visual das chamadas recebidas no endpoint /backend/v1/api/chamados.
// Dados vêm dos pb_hooks (rotas autenticadas); chaves_api/log_api não têm
// regras públicas, então toda leitura/gravação passa pelos hooks.
import { useCallback, useEffect, useState } from 'react'
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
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
import { toast } from 'sonner'
import LogoIarx from '@/components/LogoIarx'
import { pb } from '@/lib/pocketbase/client'
import { isSessaoExpirada, limparSessaoExpirada } from '@/state/errosGravacao'

interface ChaveApi {
  id: string
  nome: string
  prefixo: string
  ativo: boolean
  created: string
  ultimoUso: string | null
}

interface LogApi {
  id: string
  chaveNome: string
  metodo: string
  rota: string
  status: number
  payloadResumido: string
  resposta: string
  created: string
}

interface ChaveCriada extends ChaveApi {
  valor: string
}

const URL_ENDPOINT =
  'https://painel-de-gestao-de-ti-1228c.shrd01.internal.goskip.dev/backend/v1/api/chamados'

const CORPO_EXEMPLO = `{
  "acao": "criar",
  "cliente": "Matriz SP",
  "equipamento": "Notebook Dell 3520",
  "tipo": "Suporte N1",
  "descricao": "Impressora não responde",
  "prioridade": "Alta"
}`

function dataCurta(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function Integracoes() {
  const [chaves, setChaves] = useState<ChaveApi[]>([])
  const [logs, setLogs] = useState<LogApi[]>([])
  const [carregando, setCarregando] = useState(true)
  const [dialogoNova, setDialogoNova] = useState(false)
  const [nomeNova, setNomeNova] = useState('')
  const [criando, setCriando] = useState(false)
  const [chaveCriada, setChaveCriada] = useState<ChaveCriada | null>(null)
  const [mostrarValor, setMostrarValor] = useState(false)
  const [logAberto, setLogAberto] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [ch, lg] = await Promise.all([
        pb.send('/backend/v1/api/chaves', {}),
        pb.send('/backend/v1/api/log', {}),
      ])
      setChaves((ch as { chaves: ChaveApi[] }).chaves ?? [])
      setLogs((lg as { logs: LogApi[] }).logs ?? [])
    } catch (e) {
      if (isSessaoExpirada(e)) limparSessaoExpirada()
      toast.error('Falha ao carregar chaves/log de API.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Integrações (API) | Service Desk IARX'
    void carregar()
  }, [carregar])

  const criarChave = async () => {
    if (!nomeNova.trim()) {
      toast.error('Dê um nome à chave (ex.: "N8N Automações").')
      return
    }
    setCriando(true)
    try {
      const res = (await pb.send('/backend/v1/api/chaves', {
        method: 'POST',
        body: JSON.stringify({ nome: nomeNova.trim() }),
        headers: { 'Content-Type': 'application/json' },
      })) as { chave: ChaveCriada }
      setChaveCriada(res.chave)
      setMostrarValor(true)
      setDialogoNova(false)
      setNomeNova('')
      await carregar()
      toast.success('Chave criada — copie agora: ela será mostrada apenas uma vez.')
    } catch (e) {
      if (isSessaoExpirada(e)) limparSessaoExpirada()
      toast.error('Falha ao criar a chave.')
    } finally {
      setCriando(false)
    }
  }

  const revogar = async (chave: ChaveApi) => {
    try {
      await pb.send(`/backend/v1/api/chaves/${chave.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ativo: !chave.ativo }),
        headers: { 'Content-Type': 'application/json' },
      })
      toast.success(chave.ativo ? 'Chave revogada.' : 'Chave reativada.')
      await carregar()
    } catch (e) {
      if (isSessaoExpirada(e)) limparSessaoExpirada()
      toast.error('Falha ao alterar a chave.')
    }
  }

  const copiar = async (valor: string) => {
    try {
      await navigator.clipboard.writeText(valor)
      toast.success('Copiado para a área de transferência.')
    } catch {
      toast.error('Não foi possível copiar — selecione o valor manualmente.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-iarx-azul-marinho">
            <Plug className="w-6 h-6 text-iarx-azul-claro" aria-hidden /> Integrações (API)
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Chaves de acesso para automações externas (N8N, scripts) criarem, lerem, atualizarem e
            excluírem chamados no Service Desk IARX, com log completo das chamadas.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={() => void carregar()} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setChaveCriada(null)
              setDialogoNova(true)
            }}
            className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro gap-1.5"
          >
            <Plus className="w-4 h-4" /> Nova chave
          </Button>
        </div>
      </div>

      {/* ------------------------------- Chaves ------------------------------- */}
      <section aria-labelledby="tit-chaves" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <h2 id="tit-chaves" className="flex items-center gap-2 font-semibold text-slate-900">
            <KeyRound className="w-4 h-4 text-iarx-amarelo-escuro" aria-hidden /> Chaves de acesso
          </h2>
          <span className="text-xs text-slate-400">{chaves.length} chave(s)</span>
        </div>
        {carregando ? (
          <p className="p-4 text-sm text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…
          </p>
        ) : chaves.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">
            Nenhuma chave ainda. Crie a primeira para liberar o acesso do N8N.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100" role="list">
            {chaves.map((ch) => (
              <li key={ch.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-800">{ch.nome}</p>
                  <p className="text-xs text-slate-500 font-mono">
                    {ch.prefixo}•••••••••••• · criada em {dataCurta(ch.created)}
                  </p>
                </div>
                <p className="text-xs text-slate-500">
                  Último uso: <span className="font-medium">{dataCurta(ch.ultimoUso)}</span>
                </p>
                <span
                  className={
                    ch.ativo
                      ? 'inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200'
                  }
                >
                  {ch.ativo ? 'Ativa' : 'Revogada'}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-iarx-vermelho border-iarx-vermelho/30 hover:bg-iarx-vermelho-claro/40"
                  onClick={() => void revogar(ch)}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden />
                  <span className="sr-only sm:not-sr-only sm:ml-1">
                    {ch.ativo ? 'Revogar' : 'Reativar'}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --------------------------- Log de chamadas --------------------------- */}
      <section aria-labelledby="tit-log" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <h2 id="tit-log" className="flex items-center gap-2 font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-iarx-azul-claro" aria-hidden /> Log de chamadas
            recebidas
          </h2>
          <span className="text-xs text-slate-400">{logs.length} registro(s)</span>
        </div>
        {logs.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">
            Nenhuma chamada ainda. Teste o endpoint no bloco N8N abaixo — cada chamada aparece aqui.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100" role="list">
            {logs.map((lg) => {
              const ok = lg.status >= 200 && lg.status < 400
              const aberto = logAberto === lg.id
              return (
                <li key={lg.id}>
                  <button
                    type="button"
                    aria-expanded={aberto}
                    onClick={() => setLogAberto(aberto ? null : lg.id)}
                    className="w-full flex flex-wrap items-center gap-3 px-4 py-3 text-sm text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-iarx-azul-claro"
                  >
                    <span
                      className={
                        ok
                          ? 'inline-flex px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-700'
                          : 'inline-flex px-2 py-0.5 rounded text-xs font-bold bg-iarx-vermelho-claro text-iarx-vermelho-escuro'
                      }
                    >
                      {lg.status}
                    </span>
                    <span className="font-mono text-xs font-bold text-iarx-azul-marinho">
                      {lg.metodo}
                    </span>
                    <span className="font-mono text-xs text-slate-500 truncate">{lg.rota}</span>
                    <span className="text-xs text-slate-400 ml-auto">{dataCurta(lg.created)}</span>
                  </button>
                  {aberto && (
                    <div className="px-4 pb-3 space-y-1.5 text-xs bg-slate-50/60">
                      <p className="text-slate-500">
                        Chave:{' '}
                        <span className="font-semibold">{lg.chaveNome || 'desconhecida'}</span>
                      </p>
                      <div>
                        <p className="font-semibold text-slate-600 mb-0.5">Payload recebido:</p>
                        <pre className="whitespace-pre-wrap break-all font-mono bg-white border border-slate-200 rounded p-2 text-slate-700">
                          {lg.payloadResumido || '—'}
                        </pre>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-600 mb-0.5">Resposta:</p>
                        <pre className="whitespace-pre-wrap break-all font-mono bg-white border border-slate-200 rounded p-2 text-slate-700">
                          {lg.resposta || '—'}
                        </pre>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* --------------------------- Guia N8N --------------------------- */}
      <section aria-labelledby="tit-n8n" className="rounded-xl border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 id="tit-n8n" className="font-semibold text-slate-900">
            Como integrar com o N8N
          </h2>
        </div>
        <div className="p-4 space-y-4 text-sm text-slate-700">
          <ol className="space-y-2 list-decimal list-inside" role="list">
            <li>Crie uma chave acima e copie o valor (mostrado uma única vez).</li>
            <li>No N8N, use o nó HTTP Request apontando para a URL abaixo.</li>
            <li>
              Envie o header <code className="font-mono">X-API-Key</code> com o valor da chave.
            </li>
          </ol>
          <div>
            <Label htmlFor="url-endpoint">URL base do endpoint</Label>
            <div className="mt-1 flex items-center gap-2">
              <Input
                id="url-endpoint"
                readOnly
                value={URL_ENDPOINT}
                className="font-mono text-xs bg-slate-50"
              />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copiar URL do endpoint"
                onClick={() => void copiar(URL_ENDPOINT)}
              >
                <Copy className="w-4 h-4" aria-hidden />
              </Button>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">
              Corpo de exemplo (criar chamado)
            </p>
            <pre className="whitespace-pre-wrap break-all font-mono text-xs bg-iarx-azul-marinho text-iarx-amarelo-claro rounded-lg p-3">
              {CORPO_EXEMPLO}
            </pre>
          </div>
          <p className="text-xs text-slate-500">
            Ações aceitas: <code className="font-mono">criar</code>,{' '}
            <code className="font-mono">atualizar</code>, <code className="font-mono">excluir</code>{' '}
            (por <code className="font-mono">numero</code> ou <code className="font-mono">id</code>
            ). GET sem ação lista os últimos 50 chamados.
          </p>
        </div>
      </section>

      {/* --------------------------- Diálogo nova chave --------------------------- */}
      <Dialog open={dialogoNova} onOpenChange={setDialogoNova}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova chave de API</DialogTitle>
            <DialogDescription>
              Um nome que identifique a automação (ex.: “N8N — chamados automáticos”).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="nome-chave">Nome da chave</Label>
            <Input
              id="nome-chave"
              value={nomeNova}
              onChange={(e) => setNomeNova(e.target.value)}
              placeholder="N8N Automações"
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoNova(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void criarChave()}
              disabled={criando}
              className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro"
            >
              {criando && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}
              Criar chave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --------------------------- Diálogo chave criada --------------------------- */}
      <Dialog
        open={!!chaveCriada}
        onOpenChange={(v) => {
          if (!v) setChaveCriada(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chave criada</DialogTitle>
            <DialogDescription>
              Copie o valor agora — ele <strong>não será exibido novamente</strong>. Só o prefixo
              fica visível depois.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={mostrarValor ? (chaveCriada?.valor ?? '') : '•'.repeat(40)}
                className="font-mono text-xs"
                aria-label="Valor da chave de API"
              />
              <Button
                variant="outline"
                size="icon"
                aria-label={mostrarValor ? 'Ocultar valor' : 'Mostrar valor'}
                onClick={() => setMostrarValor((v) => !v)}
              >
                {mostrarValor ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Copiar valor da chave"
                onClick={() => void copiar(chaveCriada?.valor ?? '')}
              >
                <Copy className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-slate-500">
              Guarde em um cofre de segredos (N8N → credentials). Sem recuperação posterior.
            </p>
          </div>
          <DialogFooter>
            <Button
              onClick={() => setChaveCriada(null)}
              className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro"
            >
              Entendi, já copiei
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <footer className="flex items-center gap-2 text-xs text-slate-400">
        <LogoIarx wordmark={false} className="[&_svg]:h-4 [&_svg]:w-4" />
        Service Desk IARX · endpoint autenticado por <code className="font-mono">X-API-Key</code>
      </footer>
    </div>
  )
}
