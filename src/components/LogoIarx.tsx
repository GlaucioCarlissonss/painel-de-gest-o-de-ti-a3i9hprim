// src/components/LogoIarx.tsx
// Marca IARX — símbolo de 4 barras diagonais + assinatura com a arte oficial.
//
// Hierarquia definida pelo dono (07/12/2026): a FERRAMENTA vem primeiro e com
// o maior destaque; o IARX vem na MESMA linha da descrição, em corpo menor,
// como assinatura ("by" + arte). NUNCA "IARX — Ferramenta".
// As linhas coloridas ficam só no símbolo principal, nunca na assinatura.
//
// REGRA DE COR NO MODO DIA (ordem do dono, 07/12/2026):
//   - nada de amarelo como cor de texto sobre branco (1,75:1 — ilegível);
//   - nada de texto branco sobre amarelo;
//   - texto e ícone usam IARX_LEITURA, com contraste medido;
//   - o amarelo puro fica só em superfície grande sem informação.
// Nenhuma lógica funcional — apenas identidade visual.
import { cn } from '@/lib/utils'
import { ArteIarx } from '@/components/brand/ArteIarx'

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
 * Tons de LEITURA no modo dia (contraste medido sobre branco):
 * marinho #2F4676 → 9,3:1 · mostarda #725912 → 6,7:1 ·
 * azul #2E4E70 → 8,6:1 · vermelho #A81F22 → 7,3:1.
 */
export const IARX_LEITURA = {
  marinho: '#2F4676',
  mostarda: '#725912',
  azul: '#2E4E70',
  vermelho: '#A81F22',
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
 * Faixa fina das 4 cores, para o rodapé. Não entra na assinatura: lá quem
 * assina é a arte (ord. do dono, 07/12/2026).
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
 * Assinatura de marca: "by" + a ARTE oficial, SEM as linhas.
 * `alturaArte` padrão 16px — medido na tela: abaixo disso a arte não se lê.
 */
export function AssinaturaIarx({
  className,
  tonClaro = false,
  alturaArte = 16,
}: {
  className?: string
  tonClaro?: boolean
  alturaArte?: number
}) {
  return (
    <span className={cn('inline-flex items-center gap-1 select-none', className)}>
      <span
        className={cn(
          'text-[11px] font-medium leading-none',
          tonClaro ? 'text-slate-300' : 'text-slate-500',
        )}
      >
        by
      </span>
      <ArteIarx altura={alturaArte} />
    </span>
  )
}

/**
 * Marca completa, na ordem certa: NOME DA FERRAMENTA grande e, na MESMA linha
 * dele, a descrição seguida de "by" + arte. Sem descrição, a assinatura desce.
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
      <BarrasIarx tamanho={tamanhoSimbolo} tonClaro={tonClaro} />
      <span className="flex flex-col leading-none min-w-0">
        <span
          className={cn(
            'text-[17px] font-extrabold tracking-tight truncate',
            tonClaro ? 'text-white' : 'text-[#2F4676]',
          )}
        >
          {ferramenta}
        </span>
        {descricao && (
          <span className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0">
            <span
              className={cn(
                'text-[11px] font-medium leading-none truncate',
                tonClaro ? 'text-slate-400' : 'text-slate-500',
              )}
            >
              {descricao}
            </span>
            {comAssinatura && (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'text-[11px] leading-none',
                    tonClaro ? 'text-slate-500' : 'text-slate-400',
                  )}
                >
                  ·
                </span>
                <AssinaturaIarx tonClaro={tonClaro} />
              </>
            )}
          </span>
        )}
        {!descricao && comAssinatura && <AssinaturaIarx className="mt-1.5" tonClaro={tonClaro} />}
      </span>
    </span>
  )
}

/**
 * Compatibilidade com o uso anterior: desenha o NOME DA FERRAMENTA em destaque
 * e, abaixo ou ao lado, a assinatura "by" + arte.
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
