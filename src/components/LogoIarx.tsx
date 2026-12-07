// src/components/LogoIarx.tsx
// Marca IARX — barras diagonais nas 4 cores institucionais.
//
// Hierarquia definida pelo dono (07/12/2026): a FERRAMENTA vem primeiro e com
// o maior destaque; o IARX vem abaixo ou ao lado, em corpo menor, como
// assinatura/chancela de marca ("by IARX"). NUNCA "IARX — Ferramenta".
// Este arquivo é a fonte única da marca nos apps IARX: paleta, símbolo e a
// assinatura. Nenhuma lógica funcional — apenas identidade visual.
import { cn } from '@/lib/utils'

/** Paleta institucional IARX — fonte única. */
export const IARX = {
  amarelo: '#E5C05B',
  azulClaro: '#4A7EB5',
  azulMarinho: '#1E2A4A',
  vermelho: '#D42B2E',
  neutro: '#1D1D1D',
  branco: '#FFFFFF',
} as const

/** As 4 barras diagonais do símbolo IARX (amarelo, azul claro, marinho, vermelho). */
export function BarrasIarx({
  className,
  tamanho = 32,
}: {
  className?: string
  /** Altura do símbolo em px */
  tamanho?: number
}) {
  const altura = tamanho
  const largura = tamanho * (34 / 32)
  return (
    <svg
      viewBox="0 0 34 32"
      width={largura}
      height={altura}
      role="img"
      aria-label="Símbolo IARX"
      focusable="false"
      className={cn('shrink-0', className)}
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

/**
 * Assinatura de marca: "by IARX" — símbolo pequeno + wordmark em corpo menor.
 * É a chancela que acompanha o nome da ferramenta, nunca o protagonista.
 */
export function AssinaturaIarx({
  className,
  tonClaro = false,
  prefixo = 'by',
}: {
  className?: string
  tonClaro?: boolean
  prefixo?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 select-none', className)}>
      <BarrasIarx tamanho={13} />
      <span
        className={cn(
          'text-[11px] font-medium leading-none tracking-wide',
          tonClaro ? 'text-slate-300' : 'text-slate-500',
        )}
      >
        {prefixo && <span className="mr-1 opacity-70">{prefixo}</span>}
        <span
          className={cn('font-bold tracking-tight', tonClaro ? 'text-white' : 'text-[#1E2A4A]')}
        >
          IARX
        </span>
      </span>
    </span>
  )
}

/**
 * Logo completo, na ordem certa: NOME DA FERRAMENTA grande + "by IARX" pequeno.
 * `ferramenta` é o que o dono enxerga primeiro; `assinatura` só aparece com
 * `comAssinatura`. Para o uso antigo (só marca, sem ferramenta) use
 * `AssinaturaIarx` ou `BarrasIarx`.
 */
export function MarcaFerramenta({
  ferramenta,
  descricao,
  className,
  tonClaro = false,
  tamanhoSimbolo = 30,
  comAssinatura = true,
}: {
  ferramenta: string
  descricao?: string
  className?: string
  tonClaro?: boolean
  tamanhoSimbolo?: number
  comAssinatura?: boolean
}) {
  return (
    <span className={cn('flex items-center gap-2.5 min-w-0', className)}>
      <BarrasIarx tamanho={tamanhoSimbolo} />
      <span className="flex flex-col leading-none min-w-0">
        <span
          className={cn(
            'text-[17px] font-extrabold tracking-tight truncate',
            tonClaro ? 'text-white' : 'text-[#1E2A4A]',
          )}
        >
          {ferramenta}
        </span>
        {descricao && (
          <span
            className={cn(
              'mt-1 text-[11px] font-medium leading-none truncate',
              tonClaro ? 'text-slate-400' : 'text-slate-500',
            )}
          >
            {descricao}
          </span>
        )}
        {comAssinatura && <AssinaturaIarx className="mt-1.5" tonClaro={tonClaro} />}
      </span>
    </span>
  )
}

/**
 * Compatibilidade: o Layout/Login antigos chamam `LogoIarx` com `subtitulo`.
 * Agora ele desenha o NOME DA FERRAMENTA em destaque e, abaixo, a assinatura.
 */
export function LogoIarx({
  className,
  wordmark = true,
  subtitulo,
  tonClaro = false,
  ferramenta = 'Service Desk',
}: {
  className?: string
  wordmark?: boolean
  subtitulo?: string
  tonClaro?: boolean
  ferramenta?: string
}) {
  if (!wordmark) {
    return <BarrasIarx className={className} />
  }
  return (
    <MarcaFerramenta
      ferramenta={ferramenta}
      descricao={subtitulo}
      className={className}
      tonClaro={tonClaro}
    />
  )
}

export default LogoIarx
