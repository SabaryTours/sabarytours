import { type NextRequest } from 'next/server'
import { updateSession } from './app/utils/supabase/middleware'

export async function proxy(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  // Only routes that need the session: the login guard for /admin and
  // /dashboard, and the "already signed in" redirect on /login and /register.
  // Running this on every public page called Supabase auth on every request
  // and was a large share of the site's CPU time. API routes read the session
  // themselves via utils/supabase/server, and the browser client refreshes it.
  matcher: ['/admin/:path*', '/dashboard/:path*', '/login', '/register'],
}
