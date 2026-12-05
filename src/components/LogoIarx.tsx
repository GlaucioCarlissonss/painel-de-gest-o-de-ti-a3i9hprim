// Marca IARX — barras diagonais nas 4 cores institucionais + wordmark bold.
// Paleta derivada do logo oficial: amarelo #E5C05B, azul claro #4A7EB5,
// azul marinho #1E2A4A e vermelho #D42B2E.
import { cn } from '@/lib/utils'

export const IARX = {
  amarelo: '#E5C05B',
  azulClaro: '#4A7EB5',
  azulMarinho: '#1E2A4A',
  vermelho: '#D42B2E',
} as const

/** As 4 barras diagonais do símbolo IARX (amarelo, azul claro, azul marinho, vermelho). */
export function BarrasIarx({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 34 32"
      role="img"
      aria-label="Símbolo IARX"
      className={cn('h-8 w-8', className)}
    >
      <g transform="skewX(-14)">
        <rect x="8" y="2" width="4.6" height="28" rx="1" fill={IARX.amarelo} />
        <rect x="14.6" y="2" width="4.6" height="28" rx="1" fill={IARX.azulClaro} />
        <rect x="21.2" y="2" width="4.6" height="28" rx="1" fill={IARX.azulMarinho} />
        <rect x="27.8" y="2" width="4.6" height="28" rx="1" fill={IARX.vermelho} />
      </g>
    </svg>
  )
}

/** Logo completo: barras + wordmark "IARX" bold (opcional "Service Desk"). */
export function LogoIarx({
  className,
  wordmark = true,
  subtitulo,
  tonClaro = false,
}: {
  className?: string
  wordmark?: boolean
  subtitulo?: string
  tonClaro?: boolean
}) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <BarrasIarx />
      {wordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'text-lg font-bold tracking-tight',
              tonClaro ? 'text-white' : 'text-[#1E2A4A]',
            )}
          >
            IARX
          </span>
          {subtitulo && (
            <span
              className={cn(
                'text-[11px] font-medium mt-0.5',
                tonClaro ? 'text-slate-300' : 'text-slate-500',
              )}
            >
              {subtitulo}
            </span>
          )}
        </span>
      )}
    </span>
  )
}

export default LogoIarx
