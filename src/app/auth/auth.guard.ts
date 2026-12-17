import { inject } from '@angular/core';
import { CanActivateFn, PRIMARY_OUTLET, Router } from '@angular/router';
import { EdaAuthService } from './eda-auth.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(EdaAuthService);
  const router = inject(Router);

  if (await auth.ensureAuthenticated()) {
    return auth.hasProductAccess
      ? true
      : router.createUrlTree(['/activate'], {
          queryParams: { redirect: state.url },
        });
  }

  return router.createUrlTree(['/login'], {
    queryParams: { redirect: state.url },
  });
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(EdaAuthService);
  const router = inject(Router);

  if (await auth.ensureAuthenticated()) {
    return router.createUrlTree([auth.hasProductAccess ? '/main/guide' : '/activate']);
  }

  return true;
};

export const activationGuard: CanActivateFn = async () => {
  const auth = inject(EdaAuthService);
  const router = inject(Router);

  if (!(await auth.ensureAuthenticated())) {
    return router.createUrlTree(['/login']);
  }
  return auth.hasProductAccess
    ? router.createUrlTree(['/main/guide'])
    : true;
};

// Only resume a protected page. In particular, '/' redirects to 'login' and
// reusing the active login route does not cause its guest guard to run again.
export function postLoginUrl(router: Router, redirect: string | null): string {
  const fallback = '/main/guide';
  if (!redirect?.startsWith('/') || redirect.startsWith('//')) return fallback;

  const segments = router.parseUrl(redirect).root.children[PRIMARY_OUTLET]?.segments;
  if (!segments?.length) return fallback;
  let route = router.config.find(candidate => candidate.path === segments[0].path);
  if (!route?.canActivate?.includes(authGuard)) return fallback;
  for (const segment of segments.slice(1)) {
    route = route.children?.find(child => child.path === segment.path);
    if (!route) return fallback;
  }
  return redirect;
}
