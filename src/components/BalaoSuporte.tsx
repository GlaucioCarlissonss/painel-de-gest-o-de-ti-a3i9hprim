// Balão flutuante de suporte rápido (usuário logado): botão de chat fixo no
// canto inferior direito que abre o FaqChat (mesma rota pública de FAQ, com
// categoria "plataforma" para priorizar dúvidas de uso interno) num popover
// lateral. Montado uma vez no Layout, disponível em todas as telas internas.
import { useEffect, useRef, useState } from 'react'
import { Headset, X } from 'lucide-react'
import FaqChat from '@/components/FaqChat'
import { cn } from '@/lib/utils'

export default function BalaoSuporte() {
  const [aberto, setAberto] = useState(false)
  const painelRef = useRef<HTMLDivElement>(null)
  const botaoRef = useRef<HTMLButtonElement>(null)

  // Escape fecha e devolve o foco ao botão (padrão de popover manual).
  useEffect(() => {
    if (!aberto) return
    const aoPressionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false)
        botaoRef.current?.focus()
      }
    }
    document.addEventListener('keydown', aoPressionar)
    return () => document.removeEventListener('keydown', aoPressionar)
  }, [aberto])

  return (
    <>
      {/* Popover lateral */}
      {aberto && (
        <div
          ref={painelRef}
          role="dialog"
          aria-modal="false"
          aria-label="Suporte rápido — chat de dúvidas"
          className="fixed bottom-24 right-4 z-40 w-[min(22rem,calc(100vw-2rem))] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-150"
        >
          <FaqChat categoria="plataforma" variante="popover" />
          <button
            type="button"
            onClick={() => {
              setAberto(false)
              botaoRef.current?.focus()
            }}
            className="sr-only"
          >
            Fechar suporte
          </button>
        </div>
      )}

      {/* Botão flutuante */}
      <button
        ref={botaoRef}
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-label={aberto ? 'Fechar suporte rápido' : 'Abrir suporte rápido'}
        className={cn(
          'fixed bottom-6 right-6 z-40 flex items-center justify-center w-14 h-14 rounded-full shadow-lg transition-transform motion-safe:hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iarx-azul-claro focus-visible:ring-offset-2',
          aberto
            ? 'bg-iarx-vermelho text-white hover:bg-iarx-vermelho-escuro'
            : 'bg-iarx-azul-marinho text-iarx-amarelo hover:bg-iarx-azul-marinho-claro',
        )}
      >
        {aberto ? (
          <X className="w-6 h-6" aria-hidden />
        ) : (
          <Headset className="w-6 h-6" aria-hidden />
        )}
      </button>
    </>
  )
}
