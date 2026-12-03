// Camada de anexos reais (Fase anexos): upload de arquivos (fotos jpg/png e
// documentos pdf) nas coleções `locacoes` e `chamados` via FormData do
// PocketBase, e construção de URL pública de download dos arquivos.
// O cliente pb (src/lib/pocketbase/client.ts) já aponta para o Skip Cloud.
import pb from '@/lib/pocketbase/client'
import type { RecordModel } from 'pocketbase'

/** Tipos aceitos nos inputs de arquivo do app. */
export const ANEXOS_ACEITOS = 'image/jpeg,image/png,application/pdf'
/** Tamanho máximo por arquivo (20 MB, igual ao maxSize da migração). */
export const ANEXO_TAM_MAX = 20 * 1024 * 1024

/** Converte o campo file[] do PocketBase em nomes de arquivo seguros. */
export function nomesDeAnexos(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.filter((v): v is string => typeof v === 'string' && !!v)
  if (typeof valor === 'string' && valor.trim()) return [valor]
  return []
}

/** URL para visualizar/baixar um anexo gravado no PocketBase. */
export function urlDeAnexo(colecao: string, id: string, arquivo: string): string {
  const rec = { collectionName: colecao, collectionId: '', id } as unknown as RecordModel
  return pb.files.getURL(rec, arquivo, { download: true })
}

/** Anexa os arquivos do input (FileList ou File[]) a um FormData já iniciado. */
export function anexarAoForm(form: FormData, arquivos: FileList | File[] | null): void {
  if (!arquivos) return
  for (const f of Array.from(arquivos)) form.append('anexos', f)
}

/** Mensagem amigável quando o arquivo não passa na validação do input. */
export function motivoRejeicao(arquivo: File): string | null {
  if (arquivo.size > ANEXO_TAM_MAX) return `"${arquivo.name}" passa de 20 MB.`
  const ok = ['image/jpeg', 'image/png', 'application/pdf'].includes(arquivo.type)
  if (!ok) return `"${arquivo.name}" não é jpg, png ou pdf.`
  return null
}
