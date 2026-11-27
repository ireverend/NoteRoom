import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseConfig } from './config';

type CookieToSet = {
  name: string;
  value: string;
  options?: CookieOptions;
};

const AUTH_ROUTES = ['/login', '/signup', '/verify', '/forgot-password'];
const PUBLIC_ROUTES = ['/privacy', '/terms'];
const ONBOARDING_ROUTE = '/onboarding';
const WALKTHROUGH_ROUTE = '/how-to-use';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { url, anonKey, isConfigured } = getSupabaseConfig();
  if (!isConfigured) {
    return supabaseResponse;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isApiRoute = pathname.startsWith('/api/');
  if (isApiRoute) {
    return supabaseResponse;
  }

  const isAuthRoute = AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
  const isPublicRoute = PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );

  const isOnboardingRoute =
    pathname === ONBOARDING_ROUTE ||
    pathname.startsWith(`${ONBOARDING_ROUTE}/`);
  const isWalkthroughRoute =
    pathname === WALKTHROUGH_ROUTE ||
    pathname.startsWith(`${WALKTHROUGH_ROUTE}/`);

  if (!user && !isAuthRoute && !isPublicRoute) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    return NextResponse.redirect(redirectUrl);
  }

  if (user && isAuthRoute) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/';
    redirectUrl.search = '';
    return NextResponse.redirect(redirectUrl);
  }

  if (user && !isPublicRoute) {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('onboarding_done, walkthrough_done')
      .eq('id', user.id)
      .maybeSingle();

    if (!profileError && profile) {
      if (profile.onboarding_done === false && !isOnboardingRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = ONBOARDING_ROUTE;
        redirectUrl.search = '';
        return NextResponse.redirect(redirectUrl);
      }

      if (profile.onboarding_done === true && isOnboardingRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname =
          profile.walkthrough_done === false ? WALKTHROUGH_ROUTE : '/';
        redirectUrl.search = '';
        return NextResponse.redirect(redirectUrl);
      }

      if (
        profile.onboarding_done === true &&
        profile.walkthrough_done === false &&
        !isWalkthroughRoute
      ) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = WALKTHROUGH_ROUTE;
        redirectUrl.search = '';
        return NextResponse.redirect(redirectUrl);
      }
    } else if (profileError) {
      // Safe fallback if walkthrough_done migration hasn't been run yet
      const { data: fallbackProfile } = await supabase
        .from('profiles')
        .select('onboarding_done')
        .eq('id', user.id)
        .maybeSingle();

      if (fallbackProfile?.onboarding_done === false && !isOnboardingRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = ONBOARDING_ROUTE;
        redirectUrl.search = '';
        return NextResponse.redirect(redirectUrl);
      }

      if (fallbackProfile?.onboarding_done === true && isOnboardingRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = '/';
        redirectUrl.search = '';
        return NextResponse.redirect(redirectUrl);
      }
    }
  }

  return supabaseResponse;
}
