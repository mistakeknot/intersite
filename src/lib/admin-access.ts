// This module runs on the server. Only the request's Clerk backend record can grant access.
type Identity = {
  id: string;
  banned?: boolean;
  locked?: boolean;
  primaryEmailAddressId: string | null;
  emailAddresses: Array<{
    id: string;
    emailAddress: string;
    verification: { status: string | null } | null;
  }>;
  externalAccounts: Array<{
    provider: string;
    providerUserId: string;
    username: string | null;
    verification: { status: string | null } | null;
  }>;
};
type Context = {
  request: Request;
  locals: {
    auth(): { isAuthenticated: boolean; userId: string | null };
    currentUser(): Promise<Identity | null>;
  };
};

const users = new WeakMap<Request, Promise<Identity | null>>();
const headers = { 'Cache-Control': 'private, no-store' };
const forbidden = () => new Response('Forbidden', { status: 403, headers });
const normalized = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const list = (raw?: string) => new Set((raw ?? '').split(',').map(normalized).filter(Boolean));

export function isAdminPath(path: string) {
  try {
    const decoded = decodeURIComponent(path).replaceAll('\\', '/');
    return /^\/+admin/i.test(decoded);
  } catch {
    // The resource repeats the access check even if routing normalizes a path differently.
    return true;
  }
}

function matches(user: Identity, emails: Set<string>, names: Set<string>) {
  if (user.banned || user.locked) return false;
  const primary = user.emailAddresses.find(address => address.id === user.primaryEmailAddressId);
  if (user.primaryEmailAddressId && primary?.verification?.status === 'verified'
    && emails.has(normalized(primary.emailAddress))) return true;
  return user.externalAccounts.some(account =>
    (account.provider === 'github' || account.provider === 'oauth_github')
    && account.verification?.status === 'verified'
    && normalized(account.providerUserId) !== ''
    && names.has(normalized(account.username))
  );
}

export async function withAdminAccess<T>(
  context: Context,
  load: () => Promise<T>,
  env: Record<string, string | undefined> = process.env,
): Promise<Response | T> {
  try {
    const { userId, isAuthenticated } = context.locals.auth();
    if (isAuthenticated === false && userId === null) {
      return new Response(null, { status: 303, headers: { ...headers, Location: '/sign-in' } });
    }
    if (isAuthenticated !== true || !normalized(userId)) return forbidden();
    const emails = list(env.INTERSITE_AUTH_EMAILS);
    const names = list(env.INTERSITE_AUTH_USERNAMES);
    if (!emails.size && !names.size) return forbidden();

    // Middleware and the page share one backend lookup for this HTTP request.
    let pending = users.get(context.request);
    if (!pending) {
      pending = context.locals.currentUser();
      users.set(context.request, pending);
    }
    const user = await pending;
    if (!user || user.id !== userId || !matches(user, emails, names)) return forbidden();
  } catch {
    return forbidden();
  }
  return load();
}

export async function adminResponse(render: () => Promise<Response | void>) {
  try {
    const response = await render();
    if (!(response instanceof Response)) return forbidden();
    const result = new Response(response.body, response);
    result.headers.set('Cache-Control', headers['Cache-Control']);
    return result;
  } catch {
    return forbidden();
  }
}
