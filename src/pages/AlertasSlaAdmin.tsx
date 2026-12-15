// Tela admin dos Alertas de SLA via WhatsApp — rota /admin/alertas-sla (só admin).
// Configuração: ativar/desativar, tipos (em risco / vencidos), janela de horário
// (America/Sao_Paulo) e destinatários E.164. Log visual dos últimos envios no
// mesmo padrão do log de chamadas de /integracoes. Dados via rotas do hook
// alertas_sla.pb.js — as coleções não têm regras públicas.
import { useCallback, useEffect, useState } from 'react'
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import LogoIarx from '@/components/LogoIarx'
import { TelefonesClientes } from '@/pages/alertas/TelefonesClientes'
import {
  carregarConfigAlertas,
  enviarTesteAlerta,
  normalizarE164,
  salvarConfigAlertas,
  type ConfigAlertas,
  type EnvioAlerta,
  type TipoAlerta,
} from '@/services/alertasSla'
import { limparSessaoExpirada } from '@/state/errosGravacao'

const ROTULO_TIPO_ALERTA: Record<string, string> = {
  risco: 'Em risco (< 20% do prazo)',
  vencido: 'Vencidos (prazo estourado)',
  teste: 'Teste manual',
  cliente_vencido: 'Cliente — SLA vencido',
}

function dataCurta(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function AlertasSlaAdmin() {
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [enviandoTeste, setEnviandoTeste] = useState(false)
  const [config, setConfig] = useState<ConfigAlertas | null>(null)
  const [envios, setEnvios] = useState<EnvioAlerta[]>([])
  const [segredosOk, setSegredosOk] = useState(true)
  const [instancia, setInstancia] = useState('')
  const [novoNumero, setNovoNumero] = useState('')
  const [numTeste, setNumTeste] = useState('')
  const [logAberto, setLogAberto] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const res = await carregarConfigAlertas()
      setConfig(res.config)
      setEnvios(res.envios ?? [])
      setSegredosOk(res.segredosConfigurados !== false)
      setInstancia(res.instancia ?? '')
    } catch (e) {
      if (!limparSessaoExpirada(e)) toast.error('Falha ao carregar a configuração de alertas.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Alertas de SLA via WhatsApp | Serviços & Atendimento'
    void carregar()
  }, [carregar])

  const salvar = async (nova: ConfigAlertas) => {
    setSalvando(true)
    try {
      const res = (await salvarConfigAlertas(nova)) as { config?: ConfigAlertas }
      setConfig(res.config ?? nova)
      toast.success('Configuração de alertas salva.')
    } catch (e) {
      if (!limparSessaoExpirada(e)) toast.error('Falha ao salvar a configuração.')
    } finally {
      setSalvando(false)
    }
  }

  const alternarTipo = (t: TipoAlerta) => {
    if (!config) return
    const tipos = config.tipos.includes(t)
      ? config.tipos.filter((x) => x !== t)
      : [...config.tipos, t]
    void salvar({ ...config, tipos })
  }

  const adicionarNumero = () => {
    if (!config) return
    const n = normalizarE164(novoNumero)
    if (!n) {
      toast.error('Número inválido. Use DDI+DDD+número, ex.: 5511999998888.')
      return
    }
    if (config.destinatarios.includes(n)) {
      toast.error('Este número já está na lista.')
      return
    }
    void salvar({ ...config, destinatarios: [...config.destinatarios, n] })
    setNovoNumero('')
  }

  const removerNumero = (n: string) => {
    if (!config) return
    void salvar({ ...config, destinatarios: config.destinatarios.filter((d) => d !== n) })
  }

  const teste = async () => {
    const n = normalizarE164(numTeste)
    if (!n) {
      toast.error('Número de teste inválido (use DDI+DDD+número).')
      return
    }
    setEnviandoTeste(true)
    try {
      const r = await enviarTesteAlerta(n)
      if (r.ok) toast.success(r.mensagem ?? 'Mensagem de teste enviada.')
      else toast.error(r.erro ?? 'Falha no envio de teste.')
      await carregar()
    } catch (e) {
      if (!limparSessaoExpirada(e)) toast.error('Falha ao enviar o teste.')
    } finally {
      setEnviandoTeste(false)
    }
  }

  const alterarHorario = (bruto: string) => {
    if (!config) return
    // Aceita vazio (sempre envia) ou HH:MM-HH:MM; grava ao digitar, tolerante.
    const limpo = bruto.trim().replace(/\s/g, '')
    if (limpo && !/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(limpo)) {
      setConfig({ ...config, horario: limpo })
      return
    }
    void salvar({ ...config, horario: limpo })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-iarx-azul-marinho">
            <BellRing className="w-6 h-6 text-iarx-azul-claro" aria-hidden /> Alertas de SLA via
            WhatsApp
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            A cada 15 minutos o sistema avalia os chamados abertos com prazo e envia alerta WhatsApp
            quando um chamado entra em risco (resta menos de 20% do prazo) ou fica vencido. Cada
            alerta é enviado uma única vez por chamado/tipo.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void carregar()} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar
        </Button>
      </div>

      {!segredosOk && (
        <div className="rounded-lg border border-iarx-amarelo/40 bg-iarx-amarelo-claro/60 px-4 py-3 text-sm text-iarx-azul-marinho">
          Segredos da Evolution API não configurados no servidor — os alertas estão em modo inativo
          (nada é enviado). Configure <code className="font-mono">EVOLUTION_API_URL</code> e{' '}
          <code className="font-mono">EVOLUTION_API_KEY</code> para ativar.
        </div>
      )}

      {carregando || !config ? (
        <p className="p-4 text-sm text-slate-500 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…
        </p>
      ) : (
        <>
          {/* ------------------------- Configuração ------------------------- */}
          <section
            aria-labelledby="tit-cfg"
            className="rounded-xl border border-slate-200 bg-white"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <h2 id="tit-cfg" className="flex items-center gap-2 font-semibold text-slate-900">
                <BellRing className="w-4 h-4 text-iarx-azul-claro" aria-hidden /> Configuração
              </h2>
              <span className="text-xs text-slate-400">
                {instancia ? `instância: ${instancia}` : '—'}
              </span>
            </div>
            <div className="p-4 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="alertas-ativo">Alertas de SLA ativos</Label>
                  <p className="text-xs text-slate-500">
                    Desativado: nada é enviado (o cron continua rodando, sem efeito).
                  </p>
                </div>
                <Switch
                  id="alertas-ativo"
                  checked={config.ativo}
                  onCheckedChange={(v) => void salvar({ ...config, ativo: v })}
                  disabled={salvando}
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-slate-900">Tipos de alerta</legend>
                <div className="flex flex-col gap-2">
                  {(['risco', 'vencido'] as TipoAlerta[]).map((t) => (
                    <label
                      key={t}
                      className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer"
                    >
                      <Checkbox
                        checked={config.tipos.includes(t)}
                        onCheckedChange={() => alternarTipo(t)}
                        disabled={salvando}
                        aria-label={ROTULO_TIPO_ALERTA[t]}
                      />
                      {ROTULO_TIPO_ALERTA[t]}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="alertas-cliente">Notificar cliente sobre SLA vencido</Label>
                  <p className="text-xs text-slate-500">
                    Quando o SLA de um chamado vence, envia WhatsApp ao telefone cadastrado do
                    cliente daquele chamado — uma única vez, com mensagem própria e cordial.
                    Respeita a janela e o interruptor geral; o telefone vem do cadastro de clientes.
                  </p>
                </div>
                <Switch
                  id="alertas-cliente"
                  checked={config.notificarCliente}
                  onCheckedChange={(v) => void salvar({ ...config, notificarCliente: v })}
                  disabled={salvando}
                />
              </div>

              <div className="space-y-1.5 max-w-xs">
                <Label htmlFor="alertas-horario">Janela de envio (horário de Brasília)</Label>
                <Input
                  id="alertas-horario"
                  value={config.horario}
                  onChange={(e) => alterarHorario(e.target.value)}
                  placeholder="08:00-18:00 (vazio = sempre)"
                  autoComplete="off"
                  inputMode="numeric"
                />
                <p className="text-xs text-slate-500">
                  Fora da janela nada é enviado. Formato HH:MM-HH:MM.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="alertas-numero">Números destinatários (WhatsApp)</Label>
                <div className="flex items-center gap-2 max-w-md">
                  <Input
                    id="alertas-numero"
                    value={novoNumero}
                    onChange={(e) => setNovoNumero(e.target.value)}
                    placeholder="5511999998888"
                    autoComplete="off"
                    inputMode="tel"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        adicionarNumero()
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    onClick={adicionarNumero}
                    disabled={salvando}
                    className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Adicionar
                  </Button>
                </div>
                {config.destinatarios.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Nenhum número ainda — sem destinatários nada é enviado.
                  </p>
                ) : (
                  <ul className="flex flex-wrap gap-2" role="list">
                    {config.destinatarios.map((n) => (
                      <li
                        key={n}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full border border-slate-200 bg-slate-50 text-sm font-mono"
                      >
                        <Phone className="w-3.5 h-3.5 text-iarx-azul-claro" aria-hidden />
                        {n}
                        <button
                          type="button"
                          aria-label={`Remover ${n}`}
                          onClick={() => removerNumero(n)}
                          className="p-1 rounded-full hover:bg-iarx-vermelho-claro/60 text-iarx-vermelho-escuro focus-visible:outline-2 focus-visible:outline-iarx-azul-claro"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-4">
                <Label htmlFor="alertas-teste">Testar envio agora</Label>
                <div className="flex items-center gap-2 max-w-md">
                  <Input
                    id="alertas-teste"
                    value={numTeste}
                    onChange={(e) => setNumTeste(e.target.value)}
                    placeholder="5511999998888"
                    autoComplete="off"
                    inputMode="tel"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void teste()}
                    disabled={enviandoTeste}
                    className="gap-1.5"
                  >
                    {enviandoTeste ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Enviar teste
                  </Button>
                </div>
              </div>
            </div>
          </section>

          <TelefonesClientes />

          {/* --------------------------- Log de envios --------------------------- */}
          <section
            aria-labelledby="tit-log"
            className="rounded-xl border border-slate-200 bg-white"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <h2 id="tit-log" className="flex items-center gap-2 font-semibold text-slate-900">
                <Send className="w-4 h-4 text-iarx-azul-claro" aria-hidden /> Últimos envios
              </h2>
              <span className="text-xs text-slate-400">{envios.length} registro(s)</span>
            </div>
            {envios.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">
                Nenhum envio ainda. Use “Enviar teste” ou aguarde o cron avaliar os chamados.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100" role="list">
                {envios.map((lg) => {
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
                            lg.enviado
                              ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-700'
                              : 'inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-iarx-vermelho-claro text-iarx-vermelho-escuro'
                          }
                        >
                          {lg.enviado ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" aria-hidden />
                          )}
                          {lg.enviado ? 'Enviado' : 'Erro'}
                        </span>
                        <span className="font-semibold text-iarx-azul-marinho">
                          {lg.chamadoNumero || '(teste)'}
                        </span>
                        <span className="text-xs text-slate-500 truncate">{lg.cliente}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          {ROTULO_TIPO_ALERTA[lg.tipo] ?? lg.tipo}
                        </span>
                        <span className="font-mono text-xs text-slate-500">{lg.destinatario}</span>
                        <span className="text-xs text-slate-400 ml-auto">
                          {dataCurta(lg.quandoISO)}
                        </span>
                      </button>
                      {aberto && (
                        <div className="px-4 pb-3 bg-slate-50/60">
                          <p className="text-xs font-semibold text-slate-600 mb-0.5">Mensagem:</p>
                          <pre className="whitespace-pre-wrap break-all font-mono bg-white border border-slate-200 rounded p-2 text-slate-700 text-xs">
                            {lg.mensagem || '—'}
                          </pre>
                          {!lg.enviado && lg.erro && (
                            <p className="text-xs text-iarx-vermelho-escuro mt-1">
                              Erro: {lg.erro}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <footer className="flex items-center gap-2 text-xs text-slate-400">
        <LogoIarx wordmark={false} className="[&_svg]:h-4 [&_svg]:w-4" />
        Serviços & Atendimento IARX · alertas enviados pela Evolution API (canal próprio do app)
      </footer>
    </div>
  )
}
