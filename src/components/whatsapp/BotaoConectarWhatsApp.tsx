// Botão de conexão do WhatsApp + modal de QR Code. Fala com as rotas reais do
// pb_hooks (whatsapp.pb.js): /status, /conectar, /qrcode, /instancias.
//
// IMPORTANTE (05/12/2026): o backend NÃO tem mais instância padrão. `conectar`
// e `qrcode` respondem 400 sem `instancia`, porque parear/conectar pelo número
// errado é o defeito que separa o WhatsApp do TI do WhatsApp pessoal. Quem usa
// este botão precisa passar `instancia`.
import { useEffect, useRef, useState } from 'react'
import { Loader2, MonitorSmartphone, QrCode, RefreshCw, Smartphone } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export type EstadoWhats =
  | 'carregando'
  | 'nao_configurado'
  | 'desconectado'
  | 'conectando'
  | 'conectado'

export interface EstadoConexao {
  estado: EstadoWhats
  detalhe?: string
  instancia?: string
}

interface RespostaStatus {
  configurado?: boolean
  estado?: string
  detalhe?: string
  mensagem?: string
  instancia?: string
}

const mensagemDe = (err: unknown, padrao: string) =>
  err instanceof Error && err.message ? err.message : padrao

/** Consulta o estado de UMA instância. Sem `instancia`, o backend responde
 *  sobre a instância própria do app (diagnóstico) e devolve qual foi. */
export async function consultarStatusWhats(instancia?: string): Promise<EstadoConexao> {
  try {
    const qs = instancia ? `?instancia=${encodeURIComponent(instancia)}` : ''
    const d = (await pb.send(`/backend/v1/whatsapp/status${qs}`, {
      method: 'GET',
    })) as RespostaStatus
    if (d.configurado === false) return { estado: 'nao_configurado', detalhe: d.mensagem }
    if (d.estado === 'connected')
      return { estado: 'conectado', detalhe: d.detalhe, instancia: d.instancia }
    if (d.estado === 'connecting')
      return { estado: 'conectando', detalhe: d.detalhe, instancia: d.instancia }
    return { estado: 'desconectado', detalhe: d.detalhe, instancia: d.instancia }
  } catch {
    return { estado: 'desconectado', detalhe: 'Sem comunicação com o servidor.' }
  }
}

export function BadgeConexao({ estado }: { estado: EstadoWhats }) {
  const config: Record<EstadoWhats, { rotulo: string; classes: string; pulso: boolean }> = {
    carregando: {
      rotulo: 'Verificando…',
      classes: 'bg-slate-100 text-slate-600 border-slate-300',
      pulso: false,
    },
    nao_configurado: {
      rotulo: 'Modo Demo',
      classes: 'bg-iarx-amarelo-claro text-iarx-azul-marinho border-iarx-amarelo-escuro/30',
      pulso: true,
    },
    desconectado: {
      rotulo: 'Desconectado',
      classes: 'bg-iarx-vermelho-claro/40 text-iarx-vermelho-escuro border-iarx-vermelho/30',
      pulso: false,
    },
    conectando: {
      rotulo: 'Conectando…',
      classes: 'bg-iarx-amarelo-claro text-iarx-amarelo-escuro border-iarx-amarelo/40',
      pulso: true,
    },
    conectado: {
      rotulo: 'Conectado',
      classes: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      pulso: false,
    },
  }
  const c = config[estado]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold',
        c.classes,
      )}
    >
      <span
        className={cn('w-1.5 h-1.5 rounded-full', c.pulso && 'animate-pulse', {
          'bg-iarx-vermelho': estado === 'nao_configurado',
          'bg-emerald-600': estado === 'conectado',
          'bg-iarx-amarelo-escuro': estado === 'conectando',
          'bg-iarx-vermelho-escuro': estado === 'desconectado',
          'bg-slate-400': estado === 'carregando',
        })}
        aria-hidden
      />
      {c.rotulo}
    </span>
  )
}

export default function BotaoConectarWhatsApp({
  estado,
  aoConectar,
  instancia,
}: {
  estado: EstadoWhats
  aoConectar: () => void // recarrega o estado após o modal fechar
  /** Instância a conectar/parear. Sem ela, o botão fica desabilitado. */
  instancia?: string
}) {
  const [modalAberto, setModalAberto] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const [pairingCode, setPairingCode] = useState('')
  const [erroQr, setErroQr] = useState('')
  const [carregandoQr, setCarregandoQr] = useState(false)
  const [estadoModal, setEstadoModal] = useState<EstadoConexao>({ estado: 'carregando' })
  const pollingRef = useRef<number | null>(null)

  // Polling do status enquanto o modal está aberto — o badge vira
  // "Conectado" sozinho quando o celular escanear o QR.
  useEffect(() => {
    if (!modalAberto || !instancia) return
    let cancelado = false
    const tick = async () => {
      const s = await consultarStatusWhats(instancia)
      if (cancelado) return
      setEstadoModal(s)
      if (s.estado === 'conectado') {
        setQr(null)
        aoConectar()
        return // mantém o modal aberto exibindo o sucesso
      }
      pollingRef.current = window.setTimeout(tick, 3000)
    }
    void tick()
    return () => {
      cancelado = true
      if (pollingRef.current) window.clearTimeout(pollingRef.current)
    }
  }, [modalAberto, aoConectar, instancia])

  const abrirModal = async () => {
    if (!instancia) return
    setModalAberto(true)
    setErroQr('')
    setQr(null)
    setPairingCode('')
    setEstadoModal({ estado: 'carregando' })
    // 1) cria/verifica a instância ESCOLHIDA (nunca a de outro cliente)
    try {
      await pb.send('/backend/v1/whatsapp/conectar', { method: 'POST', body: { instancia } })
    } catch (err) {
      setErroQr(mensagemDe(err, 'Não foi possível iniciar a conexão.'))
      return
    }
    // 2) busca o QR de pareamento da mesma instância
    setCarregandoQr(true)
    try {
      const d = (await pb.send(
        `/backend/v1/whatsapp/qrcode?instancia=${encodeURIComponent(instancia)}`,
        { method: 'GET' },
      )) as {
        ok?: boolean
        qrBase64?: string
        pairingCode?: string
        mensagem?: string
      }
      if (!d.qrBase64) {
        setErroQr(d.mensagem || 'QR Code indisponível — tente novamente.')
        return
      }
      setQr(d.qrBase64)
      setPairingCode(d.pairingCode || '')
    } catch (err) {
      setErroQr(mensagemDe(err, 'Sem comunicação com o servidor ao buscar o QR Code.'))
    } finally {
      setCarregandoQr(false)
    }
  }

  const conectadoNoModal = estadoModal.estado === 'conectado'

  return (
    <>
      <Button
        onClick={() => void abrirModal()}
        disabled={!instancia}
        title={instancia ? `Conectar ${instancia}` : 'Escolha o número antes de conectar'}
        className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro gap-1.5"
      >
        <MonitorSmartphone className="w-4 h-4" aria-hidden />
        {instancia ? `Conectar ${instancia}` : 'Conectar WhatsApp'}
      </Button>

      <Dialog
        open={modalAberto}
        onOpenChange={(v) => {
          setModalAberto(v)
          if (!v) aoConectar()
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-iarx-azul-claro" aria-hidden />
              Conectar {instancia}
            </DialogTitle>
            <DialogDescription>
              Escaneie o QR Code com o celular que tem este número. O status atualiza
              automaticamente — quando conectar, o badge vira “Conectado”.
            </DialogDescription>
          </DialogHeader>

          {conectadoNoModal ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <span className="flex items-center justify-center w-14 h-14 rounded-full bg-emerald-100 text-emerald-700">
                <MonitorSmartphone className="w-7 h-7" aria-hidden />
              </span>
              <p className="font-bold text-iarx-azul-marinho">WhatsApp conectado!</p>
              <p className="text-sm text-slate-500 max-w-xs">
                A partir de agora as conversas deste número chegam aqui no painel.
              </p>
              <Button
                onClick={() => setModalAberto(false)}
                className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro"
              >
                Ir para as conversas
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 py-2">
              <div className="relative w-56 h-56 rounded-xl bg-iarx-azul-marinho flex items-center justify-center overflow-hidden">
                {carregandoQr ? (
                  <Loader2 className="w-8 h-8 text-iarx-amarelo animate-spin" aria-hidden />
                ) : qr ? (
                  <img
                    src={qr}
                    alt="QR Code de pareamento do WhatsApp"
                    width={224}
                    height={224}
                    className="w-full h-full object-contain p-2 bg-white"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-iarx-azul-claro-claro px-4 text-center">
                    <Smartphone className="w-8 h-8" aria-hidden />
                    <p className="text-xs">{erroQr || 'Aguardando o QR Code…'}</p>
                  </div>
                )}
              </div>

              {pairingCode && (
                <p className="text-xs text-slate-500">
                  Ou use o código de pareamento:{' '}
                  <span className="font-mono font-bold text-iarx-azul-marinho">{pairingCode}</span>
                </p>
              )}

              <ol className="w-full space-y-1.5 text-sm text-slate-600" role="list">
                <li className="flex gap-2">
                  <span className="font-bold text-iarx-azul-claro">1.</span> Abra o WhatsApp no
                  celular deste número.
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-iarx-azul-claro">2.</span> Toque em{' '}
                  <strong>Aparelhos conectados</strong> → <strong>Conectar aparelho</strong>.
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-iarx-azul-claro">3.</span> Aponte a câmera para
                  este QR Code.
                </li>
              </ol>

              <p className="text-xs text-slate-400" role="status">
                {estadoModal.estado === 'conectando'
                  ? 'Pareamento em andamento…'
                  : 'Aguardando o escaneamento…'}
              </p>

              <Button
                variant="outline"
                size="sm"
                onClick={() => void abrirModal()}
                className="gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden /> Gerar novo QR Code
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
