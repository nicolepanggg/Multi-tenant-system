---
name: frontend-api-client
description: Build or repair a cookie-first website frontend API client under frontend/src/lib, including Axios configuration, HttpOnly-cookie authentication, typed request modules, TanStack Query hooks, uploads, error handling, and API contract verification. Use when creating or changing frontend API access, authentication state, or calls to /api endpoints in a frontend/backend monorepo.
---

# Frontend API Client

Chinese primary version: [SKILL.md](./SKILL.md)

This skill applies to a new website with this monorepo structure:

```text
backend/
docker/
docs/
e2e/
frontend/
  src/
    lib/
playgrounds/
tmp/
README.md
```

Place this file at `frontend/src/lib/SKILL.en.md`. Before changing the API client, inspect frontend callers, routes and middleware under `backend/`, request/response shapes, and relevant tests under `e2e/`. Do not infer a contract from function names alone.

## File responsibilities

- `api/client.ts`: central Axios `baseURL`, timeout, cookie credentials, and global response-error handling.
- `api/auth.ts`: login, current-user/auth-status, and logout request functions only.
- `api/<resource>.ts`: typed request functions grouped by business resource; do not accumulate every GET and POST in one large module.
- `api/types.ts` or each resource module: request and response types; avoid `any`.
- `hooks/` or the feature layer: TanStack Query hooks, authentication orchestration, and cache invalidation; do not mix React hooks into the Axios client.
- Pure transformation helpers must not call APIs or read authentication cookies.

Before adding or changing a request, verify the backend method, complete `/api/...` path, access rules, params/query/body, success response, error statuses, and side effects.

Use a generic user ID. TypeScript variables and function names use `userId`/`UserId`; URLs, JSON, and database fields use either `userId` or `user_id` according to the actual contract. Do not introduce institution-specific identifiers into shared examples.

## Authentication target: HttpOnly cookie

The authentication transport is a server-managed HttpOnly cookie, not a JWT stored in browser storage.

### Can a cookie fully replace a session?

A cookie can fully replace frontend `sessionStorage` authentication data, but it cannot replace the concept of login state and expiration. A cookie is the browser/server credential container; a session is the state or rules by which the server decides whether a user remains logged in.

Choose one complete design and do not blur the two modes:

1. **HttpOnly cookie with a server-side session**: recommended when immediate revocation matters. The cookie holds only a random, unpredictable session ID. The server, Redis, or database stores the user ID, role, expiration, and revocation state. Logout, suspension, and forced logout can take effect immediately, but a session store is required.
2. **HttpOnly cookie containing a stateless JWT**: the server validates the signature and expiry without a normal session store. Immediate logout, suspension, or refresh-token rotation still needs a denylist, token version, or refresh-token store, so do not assume the design has no server state.

In this skill, “replace sessionStorage completely with a cookie” means:

- Frontend authentication never uses `sessionStorage`, `localStorage`, or a JavaScript-readable cookie.
- The frontend does not store a JWT, session ID, expiration, trusted authorization role, or trusted `isLoggedIn` flag.
- The browser sends the HttpOnly cookie automatically; the frontend obtains the current profile from `/api/auth/me`.
- React memory or query cache may temporarily hold a non-sensitive profile and must query the server again after reload.
- Browser storage may hold unrelated UI preferences, but those preferences cannot affect backend authorization.

If “no session” also means no server-side session store, only the stateless-JWT cookie mode approaches that goal, with weaker immediate-revocation behavior. Prefer a server-side session-ID cookie for administrative systems, sensitive data, or forced logout requirements.

This is a greenfield website. Start cookie-first and do not create sessionStorage JWTs, a browser Bearer fallback, or a migration window to clean up later.

Target behavior:

- On successful `POST /api/login`, the server sets a JWT/session cookie with `Set-Cookie`.
- The authentication cookie is `HttpOnly`; production also uses `Secure` and appropriate `SameSite`, `Path`, and `Max-Age`/`Expires` attributes.
- The frontend never reads the authentication token with `document.cookie` and never writes a JWT to `sessionStorage` or `localStorage`.
- Axios uses `withCredentials: true`, allowing the browser to send cookies according to same-origin and CORS rules.
- `GET /api/auth/me`, or the explicitly agreed auth-status endpoint, is authoritative for login state and the current user profile. React state/cache is not backend authorization.
- `POST /api/logout` revokes the server session and clears the cookie with the same name, path, domain, and security attributes. The frontend then clears the user query/cache and navigates to login.
- The backend controls cookie expiration. A frontend inactivity timer may provide UI feedback but cannot replace real session expiry.
- A 401 means missing or expired authentication and may reset the auth query. A 403 means the user is authenticated but lacks permission and must not be treated as logout.

Recommended Axios client:

```ts
import axios from 'axios';

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 60_000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Notify the auth-status query without creating a redirect loop here.
    }
    return Promise.reject(error);
  },
);

export default apiClient;
```

Never add this request-interceptor behavior:

```ts
const token = sessionStorage.getItem('token');
config.headers.Authorization = `Bearer ${token}`;
```

## Backend requirements

Implement these in `backend/` from the start:

- The login response uses `response.cookie(...)`; cookie values never appear in logs or unnecessary response fields.
- Authentication middleware validates only the trusted authentication cookie for browser requests. Do not add a Bearer fallback unless a separate non-browser-client contract explicitly requires one.
- When frontend and API origins differ, CORS uses explicit origins and `credentials: true`; credentialed requests cannot use `Access-Control-Allow-Origin: *`.
- Production requires HTTPS for `Secure` cookies. In development, prefer proxying `/api` from `frontend/vite.config.ts` to `backend/` to remain same-origin. Use a separate development cookie policy only when cross-origin development is unavoidable.
- Evaluate CSRF protection for every state-changing request. SameSite may not be sufficient for every deployment; use Origin/Referer validation or a CSRF token as appropriate. A readable CSRF token is distinct from an authentication token.
- Proxy and trust settings must match the deployment so Express can detect HTTPS and set Secure cookies correctly.

## API request functions

Use paths relative to `baseURL` and do not repeat `/api`. Encode dynamic path segments with `encodeURIComponent`; use Axios `params` for complex query strings instead of manually concatenating unencoded values.

```ts
interface AccountResponse {
  success: boolean;
  data: AccountData;
}

export const getAccountByUserId = async (userId: string): Promise<AccountResponse> => {
  const response = await apiClient.get<AccountResponse>(
    `accounts/search/${encodeURIComponent(userId)}`,
  );
  return response.data;
};
```

Keep mutation bodies aligned with the backend contract:

```ts
export const updateAccount = async (
  userId: string,
  input: UpdateAccountInput,
): Promise<AccountResponse> => {
  const response = await apiClient.patch<AccountResponse>(
    `accounts/${encodeURIComponent(userId)}`,
    input,
  );
  return response.data;
};
```

Do not add cookies, JWTs, or Authorization headers separately to each request. The browser and `withCredentials` handle the cookie.

## Login, authentication status, and logout

The cookie-based frontend flow is:

```ts
export const login = async (username: string, password: string) => {
  const response = await apiClient.post<LoginResponse>('login', { username, password });
  return response.data.user;
};

export const getCurrentUser = async () => {
  const response = await apiClient.get<AuthStatusResponse>('auth/me');
  return response.data;
};

export const logout = async () => {
  await apiClient.post('logout');
};
```

Do not save or request `data.token` after login. Restore user state after reload through `/api/auth/me`; route guards wait for the auth-status query and never trust a browser-storage `isLoggedIn` flag.

Define and test the backend login, `auth/me`, and logout contracts before implementing the frontend auth flow.

## TanStack Query

- A query function calls a typed request function and does not recreate Axios configuration.
- Query keys include every filter, page, limit, user ID, and resource-specific parameter that changes the result.
- Use `enabled` to avoid sending requests before required parameters are ready.
- Invalidate only affected queries after a successful mutation; do not clear the entire cache.
- Do not hide 400, 401, 403, or validation errors with retries. Use bounded retries only for idempotent reads that may fail temporarily.
- Components show understandable messages. Logs must not contain passwords, cookies, JWTs, or complete sensitive user data.

## File upload and download

- Upload with `FormData`. In a browser, do not manually set the multipart boundary; let Axios/the browser generate the correct `Content-Type`.
- Import paths use `import/...`, matching the backend `/api/import/...` prefix.
- Client-side extension and size checks improve UX, but the backend always revalidates MIME type, size, and content.
- Downloads use the correct `responseType` and derive filenames only from trusted response headers or a client allowlist.

```ts
export const importUsers = async (file: File) => {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post('import/users', form);
  return response.data;
};
```

## Error contract

Normalize Axios failures into a shared project type that preserves HTTP status, server message, validation details, and request ID. Do not turn every unknown failure into a password error.

- 400: input or file validation error.
- 401: missing, expired, or invalid cookie.
- 403: valid login but insufficient role or object-level permission.
- 404: route or resource missing; verify the base URL and path first.
- 409: version, unique-key, or duplicate-import conflict.
- 429: rate limit; honor `Retry-After` and never retry indefinitely.
- 500: unexpected server/database error; show a general message and retain the request ID for diagnosis.

## Greenfield implementation order

1. Define cookie policy, login, authentication middleware, `GET /api/auth/me`, and logout in `backend/`; add backend tests first.
2. Configure the development `/api` proxy in `frontend/vite.config.ts`. In production, use a reverse proxy for a same-site frontend/API or configure credentialed CORS explicitly.
3. Create an Axios instance with `withCredentials: true` in `frontend/src/lib/api/client.ts` and do not add a Bearer interceptor.
4. Add typed `auth.ts` request functions and the auth-status query, then implement the route guard, `useAuth`, and Login view.
5. In `e2e/`, obtain `Set-Cookie` through the real login endpoint. Create browser-context cookies directly only when testing fixture infrastructure itself.
6. Test the development proxy, production HTTPS, reload, logout, expiry, 401, 403, cookie attributes, CORS, and CSRF protection.

Never store a JWT or session ID in a JavaScript-readable cookie. The server must set the authentication cookie as HttpOnly so frontend JavaScript cannot read the credential directly.

## Verification

Run the commands that exist in each workspace, for example:

```powershell
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix backend test
npm --prefix e2e test
git diff --check
```

Inspect each workspace's `package.json` first and use the project's real script names when they differ from these examples.

At minimum, verify that login sets the cookie, protected APIs receive it automatically, reload restores authentication, logout clears it, expiry produces 401, insufficient roles produce 403, uploads work, CORS/proxy behavior is correct, and the frontend never stores or logs a JWT.
