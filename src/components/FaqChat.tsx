// Chat de dúvidas frequente (FAQ) — consome a rota pública
// POST /backend/v1/faq/responder (pb_hooks/faq.pb.js). Componente único usado
// em dois lugares: embutido na página pública de login (variante "painel") e
// dentro do balão flutuante de suporte do painel (variante "popover").
import { useEffect, useRef, useState } from 'react'
import { Bot, Send, Loader2 } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export interface FaqChatProps {
  /** "plataforma" prioriza FAQs de uso interno (usuário logado). */
  categoria?: 'plataforma' | ''
  /** Layout compacto para popover (altura limitada, sem rodapé extenso). */
  variante?: 'painel' | 'popover'
  className?: string
}

interface Balao {
  id: number
  autor: 'bot' | 'usuario'
  texto: string
  sugestoes: string[]
  semMatch: boolean
}

let seqId = 1

// Sugestões iniciais: perguntas mais comuns do seed de FAQ (migração 1750000020).
const SUGESTOES_INICIAIS = [
  'Como abrir um chamado?',
  'Como vejo minhas locações?',
  'O que é o SLA?',
  'Como funciona o painel de TV?',
]

export default function FaqChat({ categoria = '', variante = 'painel', className }: FaqChatProps) {
  const [baloes, setBaloes] = useState<Balao[]>([
    {
      id: 0,
      autor: 'bot',
      texto:
        'Olá! 👋 Sou o assistente do Serviços & Atendimento IARX. Pergunte o que quiser sobre chamados, locações, SLA ou o uso da plataforma — ou toque numa sugestão abaixo.',
      sugestoes: SUGESTOES_INICIAIS,
      semMatch: false,
    },
  ])
  const [entrada, setEntrada] = useState('')
  const [enviando, setEnviando] = useState(false)
  const fimRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [baloes])

  const perguntar = async (texto: string) => {
    const pergunta = texto.trim()
    if (!pergunta || enviando) return
    setEnviando(true)
    setEntrada('')
    const perguntaId = seqId++
    setBaloes((b) => [
      ...b,
      { id: perguntaId, autor: 'usuario', texto: pergunta, sugestoes: [], semMatch: false },
    ])
    try {
      const dados = (await pb.send('/backend/v1/faq/responder', {
        method: 'POST',
        body: { pergunta, categoria },
      })) as {
        ok?: boolean
        resposta?: string
        sugestoes?: string[]
        semMatch?: boolean
      }
      setBaloes((b) => [
        ...b,
        {
          id: seqId++,
          autor: 'bot',
          texto: dados.resposta || 'Não consegui responder agora — tente de novo.',
          sugestoes: Array.isArray(dados.sugestoes) ? dados.sugestoes.slice(0, 4) : [],
          semMatch: dados.semMatch === true,
        },
      ])
    } catch {
      setBaloes((b) => [
        ...b,
        {
          id: seqId++,
          autor: 'bot',
          texto:
            'Não consegui falar com o servidor agora. Verifique sua conexão e tente novamente.',
          sugestoes: [],
          semMatch: true,
        },
      ])
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div
      className={cn(
        'flex flex-col bg-white overflow-hidden',
        variante === 'popover'
          ? 'h-[28rem] rounded-xl border border-slate-200 shadow-xl'
          : 'h-[26rem] rounded-2xl border border-slate-200 shadow-lg',
        className,
      )}
    >
      {/* Cabeçalho do chat */}
      <header
        className={cn(
          'flex items-center gap-3 px-4 py-3 text-white shrink-0',
          'bg-gradient-to-r from-iarx-azul-marinho via-iarx-azul-marinho-claro to-iarx-azul-claro',
        )}
      >
        <span className="flex items-center justify-center w-9 h-9 rounded-full bg-iarx-amarelo text-iarx-azul-marinho shrink-0">
          <Bot className="w-5 h-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold leading-tight">Dúvidas IARX</p>
          <p className="text-[11px] text-iarx-azul-claro-claro leading-tight">
            Respostas automáticas · {categoria === 'plataforma' ? 'suporte interno' : 'FAQ'}
          </p>
        </div>
      </header>

      {/* Mensagens */}
      <div
        className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50"
        aria-label="Mensagens do chat de dúvidas"
        role="log"
      >
        {baloes.map((b) => (
          <div
            key={b.id}
            className={cn('flex', b.autor === 'usuario' ? 'justify-end' : 'justify-start')}
          >
            <div
              className={cn(
                'max-w-[85%] rounded-xl px-3 py-2 text-sm',
                b.autor === 'usuario'
                  ? 'bg-iarx-azul-marinho text-white rounded-br-sm'
                  : b.semMatch
                    ? 'bg-iarx-amarelo-claro text-iarx-azul-marinho border border-iarx-amarelo-escuro/30 rounded-bl-sm'
                    : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm',
              )}
            >
              <p className="whitespace-pre-wrap break-words">{b.texto}</p>
              {b.sugestoes.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {b.sugestoes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void perguntar(s)}
                      className="text-[11px] font-semibold px-2 py-1 rounded-full bg-iarx-azul-claro/10 text-iarx-azul-claro-escuro border border-iarx-azul-claro/30 hover:bg-iarx-azul-claro/20 transition-colors text-left"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {enviando && (
          <p className="flex items-center gap-1.5 text-xs text-slate-400 px-1">
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden /> Pensando…
          </p>
        )}
        <div ref={fimRef} />
      </div>

      {/* Entrada */}
      <form
        className="flex items-center gap-2 p-2.5 border-t border-slate-200 bg-white shrink-0"
        onSubmit={(e) => {
          e.preventDefault()
          void perguntar(entrada)
        }}
      >
        <label htmlFor="faq-chat-entrada" className="sr-only">
          Sua pergunta
        </label>
        <Input
          id="faq-chat-entrada"
          value={entrada}
          onChange={(e) => setEntrada(e.target.value)}
          placeholder="Digite sua dúvida…"
          autoComplete="off"
          className="text-sm"
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Enviar pergunta"
          disabled={enviando || !entrada.trim()}
          className="bg-iarx-azul-marinho hover:bg-iarx-azul-marinho-escuro shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden />
        </Button>
      </form>
    </div>
  )
}
