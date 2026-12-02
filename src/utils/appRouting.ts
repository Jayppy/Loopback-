import {AppRoute} from '../types/commitment';

const VALID_APP_ROUTES: ReadonlySet<AppRoute> = new Set<AppRoute>([
  'dashboard',
  'promised',
  'waiting-on',
  'follow-up',
  'create',
  'history',
  'notifications',
  'settings',
]);

export function isValidAppRoute(value: string | null | undefined): value is AppRoute {
  if (!value) return false;
  return VALID_APP_ROUTES.has(value as AppRoute);
}

export interface RouteLocationLike {
  pathname?: string;
  search?: string;
  hash?: string;
}

/**
 * Resolves deep links from query (?route=...), hash (#/route or #route),
 * or pathname (/route) safely while defaulting unknown paths to 'dashboard'.
 * Never treats Firebase reserved paths (/__) as app routes.
 */
export function resolveRouteFromLocation(location: RouteLocationLike): AppRoute {
  const pathname = location.pathname ?? '/';
  if (pathname.startsWith('/__')) {
    return 'dashboard';
  }

  if (location.search) {
    try {
      const params = new URLSearchParams(location.search);
      const queryRoute = params.get('route')?.trim().toLowerCase();
      if (isValidAppRoute(queryRoute)) {
        return queryRoute;
      }
    } catch {
      // Ignore malformed search query
    }
  }

  if (location.hash) {
    const normalizedHash = location.hash
      .replace(/^#\/?/, '')
      .split('?')[0]
      .trim()
      .toLowerCase();
    if (isValidAppRoute(normalizedHash)) {
      return normalizedHash;
    }
  }

  const normalizedPath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (isValidAppRoute(normalizedPath)) {
    return normalizedPath;
  }

  return 'dashboard';
}
