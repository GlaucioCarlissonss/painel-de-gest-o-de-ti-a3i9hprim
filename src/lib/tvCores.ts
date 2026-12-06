// Utilitários de cor do Painel TV: validação de hex + contraste WCAG.
// O painel guarda corPrimaria/corFundo em #RRGGBB; a TV precisa escolher texto
// claro/escuro sobre a cor de fundo configurada (regra de luminância).

/** Normaliza um hex #RRGGBB aceito pelo backend; null quando inválido. */
export function hexValidoTv(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null
  const limpo = v.trim()
  return /^#[0-9a-fA-F]{6}$/.test(limpo) ? limpo.toUpperCase() : null
}

/** Extrai [r, g, b] de um hex #RRGGBB (entrada deve ser válida). */
function canaisDe(hex: string): [number, number, number] {
  const limpo = hexValidoTv(hex) ?? '#000000'
  return [
    parseInt(limpo.slice(1, 3), 16),
    parseInt(limpo.slice(3, 5), 16),
    parseInt(limpo.slice(5, 7), 16),
  ]
}

/** Luminância relativa WCAG (0 = preto, 1 = branco). */
export function luminanciaRelativa(hex: string): number {
  const [r, g, b] = canaisDe(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Cor de texto legível sobre a cor dada: branco sobre fundos escuros,
 * quase-preto (#0B1220) sobre claros (contraste >= ~4.5:1).
 */
export function corDeTextoSobre(hex: string): string {
  return luminanciaRelativa(hex) >= 0.35 ? '#0B1220' : '#FFFFFF'
}

/** Razão de contraste WCAG entre duas cores (1 a 21). */
export function razaoContraste(a: string, b: string): number {
  const la = luminanciaRelativa(a)
  const lb = luminanciaRelativa(b)
  const clara = Math.max(la, lb)
  const escura = Math.min(la, lb)
  return (clara + 0.05) / (escura + 0.05)
}

/**
 * Cor de destaque legível sobre o fundo dado: usa a cor pedida quando atinge
 * contraste suficiente; senão cai para claro/escuro legível sobre ela.
 */
export function corLegivelSobreFundo(cor: string, fundo: string): string {
  return razaoContraste(cor, fundo) >= 3 ? cor : corDeTextoSobre(cor)
}

/** Hex convertido para rgba() com alpha (para preenchimentos translúcidos). */
export function hexParaRgba(hex: string, alpha: number): string {
  const [r, g, b] = canaisDe(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
