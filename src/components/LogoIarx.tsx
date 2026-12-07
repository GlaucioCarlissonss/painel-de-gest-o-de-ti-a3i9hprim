// src/components/LogoIarx.tsx
// Marca IARX — símbolo de 4 barras diagonais + assinatura.
//
// Hierarquia definida pelo dono (07/12/2026): a FERRAMENTA vem primeiro e com
// o maior destaque; o IARX vem abaixo ou ao lado, em corpo menor, como
// assinatura/chancela de marca ("by IARX"). NUNCA "IARX — Ferramenta".
// Nenhuma lógica funcional — apenas identidade visual.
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

/**
 * Símbolo: 4 barras diagonais (amarelo, azul claro, marinho, vermelho).
 * Sobre fundo escuro a barra marinho desapareceria — é trocada pelo branco,
 * que é a adaptação padrão da marca.
 */
export function BarrasIarx({
  className,
  tamanho = 32,
  tonClaro = false,
}: {
  className?: string
  /** Altura do símbolo em px */
  tamanho?: number
  /** true quando o fundo é escuro */
  tonClaro?: boolean
}) {
  const largura = tamanho * (34 / 32)
  return (
    <svg
      viewBox="0 0 34 32"
      width={largura}
      height={tamanho}
      role="img"
      aria-label="Símbolo IARX"
      focusable="false"
      className={cn('shrink-0', className)}
    >
      <g transform="skewX(-14)">
        <rect x="8" y="2" width="4.6" height="28" rx="1" fill={IARX.amarelo} />
        <rect x="14.6" y="2" width="4.6" height="28" rx="1" fill={IARX.azulClaro} />
        <rect
          x="21.2"
          y="2"
          width="4.6"
          height="28"
          rx="1"
          fill={tonClaro ? IARX.branco : IARX.azulMarinho}
        />
        <rect x="27.8" y="2" width="4.6" height="28" rx="1" fill={IARX.vermelho} />
      </g>
    </svg>
  )
}

/**
 * Linhas do rodapé — as 4 barras da marca em versão discreta.
 *
 * Pedido do dono (07/12/2026): a logo com as linhas verticais não deve
 * aparecer junto do nome. As barras descem para o rodapé como uma faixa fina
 * de cores, com opacidade baixa.
 */
export function LinhasIarx({
  className,
  altura = 3,
  largura = 28,
  opacidade = 0.55,
}: {
  className?: string
  altura?: number
  largura?: number
  opacidade?: number
}) {
  const faixas = [IARX.amarelo, IARX.azulClaro, IARX.azulMarinho, IARX.vermelho]
  return (
    <span
      role="presentation"
      aria-hidden="true"
      className={cn('inline-flex items-stretch overflow-hidden rounded-[1px] shrink-0', className)}
      style={{ height: altura, width: largura, opacity: opacidade }}
    >
      {faixas.map((cor) => (
        <span key={cor} className="flex-1" style={{ backgroundColor: cor }} />
      ))}
    </span>
  )
}

/**
 * Assinatura de marca: "by IARX" em corpo menor, SEM o símbolo.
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
  // Ord. do dono (07/12/2026): o "by IARX" usa a faixa horizontal de 4 cores.
  return (
    <span className={cn('inline-flex items-center gap-1.5 select-none', className)}>
      <LinhasIarx altura={9} largura={16} opacidade={0.9} />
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
 * Marca completa, na ordem certa: NOME DA FERRAMENTA grande + "by IARX" abaixo.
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
  // Ord. do dono (07/12/2026): a logo PRINCIPAL mantém o símbolo de barras.
  return (
    <span className={cn('flex items-center gap-2.5 min-w-0', className)}>
      <BarrasIarx tamanho={tamanhoSimbolo} tonClaro={tonClaro} />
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
 * Compatibilidade com o uso anterior: desenha o NOME DA FERRAMENTA em destaque
 * e, abaixo, a assinatura "by IARX". `subtitulo` vira a linha de descrição.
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
    return <BarrasIarx className={className} tonClaro={tonClaro} />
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
