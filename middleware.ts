import { type NextRequest } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'

export async function middleware(request: NextRequest) {
  return await updateSession(request)
}

// Le immagini escluse sono solo quelle di public/, al primo livello: un indirizzo come
// /posizioni/x.png è una pagina e passa dal controllo.
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/inngest|api/internal/queue-cv-processing|[^/]*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
