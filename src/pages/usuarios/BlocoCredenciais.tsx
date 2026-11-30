// Bloco "Credenciais para envio" (Fase 10): mostra e-mail + senha do usuário
// recém-criado ou com senha redefinida, com botão copiar (com fallback para
// navegadores sem Clipboard API) e aviso de que a entrega é manual.
import { useState } from 'react'
import { Check, Copy, MailWarning } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  email: string
  senha: string
  onFechar: () => void
}

export function BlocoCredenciais({ email, senha, onFechar }: Props) {
  const [copiado, setCopiado] = useState(false)

  const copiar = async () => {
    const texto = `E-mail: ${email}\nSenha: ${senha}`
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
    } catch {
      // Fallback (sem Clipboard API ou sem permissão): seleção manual.
      window.prompt('Copie manualmente (Ctrl+C):', texto)
    }
  }

  return (
    <div
      role="status"
      className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start gap-2">
        <MailWarning className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden />
        <div>
          <h4 className="text-sm font-semibold text-emerald-800">Credenciais para envio</h4>
          <p className="text-xs text-emerald-700 mt-0.5">
            O app não envia e-mail: copie e envie por outro canal (WhatsApp, e-mail pessoal…). Esta
            senha não será exibida de novo.
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="bg-white rounded-lg border border-emerald-200 px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wide text-slate-500">E-mail</dt>
          <dd className="font-mono text-slate-900 break-all">{email}</dd>
        </div>
        <div className="bg-white rounded-lg border border-emerald-200 px-3 py-2">
          <dt className="text-[11px] uppercase tracking-wide text-slate-500">Senha</dt>
          <dd className="font-mono text-slate-900 break-all">{senha}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="bg-emerald-600 hover:bg-emerald-700"
          onClick={() => void copiar()}
        >
          {copiado ? (
            <Check className="w-4 h-4 mr-1.5" aria-hidden />
          ) : (
            <Copy className="w-4 h-4 mr-1.5" aria-hidden />
          )}
          {copiado ? 'Copiado!' : 'Copiar credenciais'}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onFechar}>
          Fechar
        </Button>
      </div>
    </div>
  )
}
