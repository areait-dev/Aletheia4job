import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isMultipostingEnabled, isMultipostingPath } from '@/utils/featureFlags'
import incorpora from '@/utils/incorpora.json'
import { isAppRoute, isUnder, PUBLIC_PAGES, PUBLIC_SECTIONS } from '@/utils/appRoutes'

export async function updateSession(request: NextRequest) {
  // Modulo incorporato nel sito di Promotergroup: pubblico e senza sessione, quindi nessun cookie.
  // Solo l'indirizzo esatto: ogni altro percorso sotto /incorpora segue le regole normali.
  if (request.nextUrl.pathname === incorpora.percorsoCandidatura) {
    return NextResponse.next()
  }

  // Multiposting: a flag spento questi endpoint non esistono (404, senza passare dal login).
  // A flag acceso il webhook ha un'autenticazione propria (secret) e salta la sessione.
  if (isMultipostingPath(request.nextUrl.pathname)) {
    if (!isMultipostingEnabled()) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (request.nextUrl.pathname === '/api/webhooks/multiposting') {
      return NextResponse.next()
    }
  }

  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          })
          supabaseResponse = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          supabaseResponse.cookies.set({
            name,
            value,
            ...options,
          })
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: '',
            ...options,
          })
          supabaseResponse = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          supabaseResponse.cookies.set({
            name,
            value: '',
            ...options,
          })
        },
      },
    }
  )

  // refreshing the auth token
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Protect routes conditionally based on authentication
  const { pathname } = request.nextUrl
  const isAuthRoute = isUnder(pathname, '/login') || isUnder(pathname, '/aziende/registrati')
  const isPublic = PUBLIC_PAGES.includes(pathname) ||
                   PUBLIC_SECTIONS.some((base) => isUnder(pathname, base)) ||
                   (isMultipostingEnabled() && isUnder(pathname, '/api/feeds'))

  if (!user && !isPublic && isAppRoute(pathname)) {
    // If not authenticated and not on a public route, redirect to login
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (user && isAuthRoute) {
     // If authenticated trying to access login, redirect to dashboard
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
