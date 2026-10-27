---
name: frontend-api-client
description: Build or repair a cookie-first website frontend API client under frontend/src/lib, including Axios configuration, HttpOnly-cookie authentication, typed request modules, TanStack Query hooks, uploads, error handling, and API contract verification. Use when creating or changing frontend API access, authentication state, or calls to /api endpoints in a frontend/backend monorepo.
---

# Frontend API Client

## Project authentication override

This project uses a signed JWT stored by the backend in an HttpOnly cookie. The browser client remains cookie-first and must not store or read the JWT. A Bearer token is supported only for the localhost-only, non-production token generator and automated API testing. This project-specific decision supersedes the server-side session default described later in this reusable guide.

English version: [SKILL.en.md](./SKILL.en.md)

本 Skill 適用於以下全新網站 monorepo：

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

將本檔放在 `frontend/src/lib/SKILL.md`。修改 API client 時，先查看 frontend caller、`backend/` route 與 middleware、request/response shape，以及 `e2e/` 相關測試。不要只根據 function 名稱猜測 API contract。

## 檔案責任

- `api/client.ts`：集中設定 Axios `baseURL`、timeout、cookie credentials 及全域 response error handling。
- `api/auth.ts`：只放 login、current-user/auth-status 及 logout request function。
- `api/<resource>.ts`：按業務 resource 分開 typed request function，不要把所有 GET/POST 塞進單一大型檔案。
- `api/types.ts` 或各 resource module：保存 request/response type，避免 `any`。
- `hooks/` 或 feature layer：放 TanStack Query hooks、auth orchestration 及 cache invalidation；不要把 React hook 混入 Axios client。
- 純資料轉換 helper 不可直接呼叫 API 或讀取 authentication cookie。

新增或修改 request 前，確認 server route 的 HTTP method、完整 `/api/...` path、權限、params/query/body、成功 response、錯誤 status 及副作用。

使用通用的 user ID 作為使用者識別碼。TypeScript variable 與 function name 使用 `userId`／`UserId`；URL、JSON 或 database 欄位採用 `userId` 還是 `user_id`，以實際 API contract 為準。不要在新網站的共用範例加入機構專用的識別碼。

## Authentication 目標：HttpOnly cookie

此 project 的目標 authentication transport 是 server-managed HttpOnly cookie，不是在 browser storage 保存 JWT。

### Cookie 可否完全取代 session？

可以完全取代 frontend 的 `sessionStorage` authentication 資料，但 cookie 不能取代「登入狀態及有效期」這個 session 概念。Cookie 是 browser 與 server 傳送憑證的容器；session 是 server 判斷使用者是否仍然登入的狀態或規則。

新網站必須採用以下其中一種完整設計，不可把兩種模式含糊混用：

1. **HttpOnly cookie + server-side session（建議需要即時撤銷的系統）：** cookie 只保存隨機、不可推測的 session ID；user ID、角色、到期時間和撤銷狀態保存在 server/Redis/database。登出、停權及強制登出可以即時生效，但需要 session store。
2. **HttpOnly cookie + stateless JWT：** cookie 保存短期簽署 JWT，server 每次驗證 signature 和 expiry，不需要一般 session store。若需要登出後立即失效、停權即時生效或 refresh-token rotation，仍需要 denylist、token version 或 refresh-token store，因此不能假設完全沒有 server-side state。

本 Skill 所稱「以 cookie 全面取代 sessionStorage」代表：

- Frontend authentication 不使用 `sessionStorage`、`localStorage` 或 JavaScript-readable cookie。
- Frontend 不保存 JWT、session ID、登入有效期、角色授權判斷或 `isLoggedIn` flag 作為可信來源。
- Browser 只自動傳送 HttpOnly authentication cookie；frontend 透過 `/api/auth/me` auth-status endpoint 取得目前 user profile。
- React memory/query cache 可以暫存非敏感 user profile；reload 後重新向 server 查詢。
- 一般 UI preference 可以使用 browser storage，但必須與 authentication 分開，不能影響 server authorization。

若需求中的「完全取代 session」是指連 server-side session store 也不要使用，只有 stateless JWT cookie 模式可接近此目標；採用前必須接受 token 在到期前較難即時撤銷的取捨。對管理系統、敏感資料或需要強制登出的網站，優先採用 server-side session ID cookie。

這是全新網站，從第一天開始採用 cookie-first authentication。不要建立 sessionStorage JWT、Bearer fallback 或之後才清理的 migration window。

目標行為：

- `POST /api/login` 驗證成功後，由 server 透過 `Set-Cookie` 設定 JWT/session cookie。
- Authentication cookie 使用 `HttpOnly`，讓 browser JavaScript 不能讀取 token；production 使用 `Secure`，並設定合適的 `SameSite`、`Path` 和 `Max-Age`/`Expires`。
- Frontend 不可使用 `document.cookie` 取得 authentication token，也不可把 JWT 寫入 `sessionStorage` 或 `localStorage`。
- Axios 使用 `withCredentials: true`，讓 browser 依 same-origin/CORS 規則自動送出 cookie。
- `GET /api/auth/me`（或在 API contract 中明確命名的 auth-status endpoint）是登入狀態及目前使用者資料的權威來源。React state/query cache 可保存非敏感 user profile，但不可當作 server authorization。
- `POST /api/logout` 由 server 使用相同 cookie name、path、domain 及 security attributes 清除 cookie；成功後 frontend 清除 user query/cache，再導向登入頁。
- Cookie expiry 由 server 決定。Frontend inactivity timer 只可作 UI 提示，不能用 `session_expiry` 取代實際 server session。
- 401 代表未登入或 session 已失效，可清除 auth query 並進入登入流程；403 代表已登入但權限不足，不可當作 logout。

建議的 Axios client：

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
      // 通知 auth state/session query；避免在 interceptor 直接造成 redirect loop。
    }
    return Promise.reject(error);
  },
);

export default apiClient;
```

不可加入以下 request-interceptor 行為：

```ts
const token = sessionStorage.getItem('token');
config.headers.Authorization = `Bearer ${token}`;
```

## Backend 配套要求

在 `backend/` 從一開始完成：

- Login response 使用 `response.cookie(...)` 設定 cookie，cookie value 不出現在 log 或非必要 response body。
- Authentication middleware 只從受信任的 authentication cookie 驗證 JWT/session；除非 API contract 明確要求第三方 token client，browser flow 不建立 Bearer fallback。
- 若 frontend 和 API 是不同 origin，CORS 必須使用明確 origin 及 `credentials: true`；credentialed request 不可使用 `Access-Control-Allow-Origin: *`。
- Production 經 HTTPS 才可使用 `Secure` cookie。Local development 優先在 `frontend/vite.config.ts` 將 `/api` proxy 到 `backend/`，保持 same-origin；若必須 cross-origin，分開設定 development cookie policy。
- 對會改變資料的 request 評估 CSRF 防護。SameSite 並非所有部署情境都足夠；按架構加入 Origin/Referer validation 或 CSRF token。CSRF token 與 authentication token 不同，可以由 frontend 讀取後放入 header。
- Proxy/trust 設定必須與實際部署一致，否則 Express 可能無法正確判斷 HTTPS 及設定 Secure cookie。

## API request function

使用相對於 `baseURL` 的 path，不要重複 `/api`。動態 path segment 必須使用 `encodeURIComponent`；複雜 query 使用 Axios `params`，不要自行拼接未編碼字串。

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

寫入資料時保持 request body 和 server contract 一致：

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

不要在每個 request 重複加入 cookie、JWT 或 `Authorization` header。Cookie 由 browser 配合 `withCredentials` 處理。

## Login、session 與 logout

Cookie 版本的 frontend 流程應是：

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

登入成功後不要保存或要求 `data.token`。頁面 reload 時用 `/api/auth/me` 還原 user state；route guard 必須等待 auth-status query 完成，不能依賴 browser storage 的 `isLoggedIn` flag。

建立 frontend auth flow 前，先在 `backend/` 定義及測試 login、`auth/me` 和 logout contract。

## TanStack Query

- Query function 只呼叫 typed request function，不直接重建 Axios config。
- Query key 包含所有會改變結果的 filter、page、limit、user ID 及 resource-specific parameter。
- 使用 `enabled` 防止必要參數未準備好時送出錯誤 request。
- Mutation 成功後精確 invalidation 相關 query；不要清除整個 cache。
- 不要用 retry 掩蓋 400、401、403 或 validation error。只有冪等而且可能暫時失敗的 read request 才考慮有限 retry。
- Component 顯示使用者可理解的訊息；console/log 不可包含密碼、cookie、JWT 或完整敏感學生資料。

## File upload 與 download

- Upload 使用 `FormData`。在 browser 中不要手動設定 multipart boundary；讓 Axios/browser 產生正確 `Content-Type`。
- Import endpoint 使用 `import/...`，配合 server 的 `/api/import/...` route prefix。
- 先在 client 檢查副檔名與大小以改善 UX，但 server 仍必須重新驗證 MIME、大小及內容。
- Download 使用正確 `responseType`，並從受信任 response header 或 client allowlist 產生檔名，防止 path/filename injection。

```ts
export const importUsers = async (file: File) => {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post('import/users', form);
  return response.data;
};
```

## Error contract

優先把 Axios error 正規化成專案共用型別，保留 HTTP status、server message、validation details 及 request ID；不要把未知 error 一律顯示成「密碼錯誤」。

- 400：輸入或檔案 validation error。
- 401：cookie 缺失、過期或無效。
- 403：登入有效但角色/object-level permission 不足。
- 404：route 或資源不存在；先確認 base URL 和 path 是否正確。
- 409：版本、unique key 或重複匯入衝突。
- 429：rate limit；依 `Retry-After` 提示，不要無限重試。
- 500：server/database unexpected error；顯示一般訊息並保留 request ID 供追查。

## 新專案建立順序

1. 在 `backend/` 定義 cookie policy、login、authentication middleware、`GET /api/auth/me` 和 logout contract，並先加入 backend 測試。
2. 在 `frontend/vite.config.ts` 設定 development `/api` proxy；production 使用 reverse proxy 將 frontend 與 API 放在同一 site，或明確設定 credentialed CORS。
3. 在 `frontend/src/lib/api/client.ts` 建立 `withCredentials: true` 的 Axios instance，不加入 Bearer interceptor。
4. 建立 typed `auth.ts` request functions 和 auth-status query，再實作 route guard、`useAuth` 及 Login view。
5. 在 `e2e/` 透過真實 login endpoint 取得 `Set-Cookie`；只有專門測試 fixture infrastructure 時才直接建立 browser-context cookie。
6. 測試 development proxy、production HTTPS、reload、logout、expiry、401、403、cookie attributes、CORS 及 CSRF protection。

不可使用 JavaScript-readable cookie 保存 JWT 或 session ID；authentication cookie 必須由 server 設定為 HttpOnly，避免憑證被 frontend JavaScript 直接讀取。

## 驗證

按改動範圍執行：

```powershell
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix backend test
npm --prefix e2e test
git diff --check
```

先查看各 workspace 的 `package.json`；如果實際 script 名稱不同，使用 project 已定義的對應命令，不要假設以上名稱一定存在。

至少驗證 login 設定 cookie、受保護 API 自動帶 cookie、reload 後 session restore、logout 清除 cookie、expiry 回 401、角色不足回 403、upload、CORS/proxy，以及 frontend 不再保存或輸出 JWT。
