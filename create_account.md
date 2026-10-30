# 建立測試帳戶及 Postman 測試流程

## 1. 建立測試學校及管理員

在專案根目錄的終端執行：

```powershell
cd backend
node scripts/create-user.js postman-admin "PostmanTest123!" "測試管理員" super_admin postman-school
cd ..
npm run dev:backend
```

腳本會建立 `postman-school` 學校、基本管理員角色及 `postman-admin` 帳戶。若同校帳戶已存在，會更新其名稱、角色及密碼並啟用帳戶。以上密碼只用於本機測試。

腳本參數格式（在 `backend/` 執行）：

```text
node scripts/create-user.js <userCode> <password> [chiName] [role] [schoolCode]
```

`role` 支援 `admin` 或 `super_admin`，預設為 `super_admin`；`schoolCode` 預設為 `default`。腳本使用 `backend/.env` 中的 SQLite 設定，應從 `backend/` 目錄執行。

## 2. 設定 Postman

建立 Collection，加入以下 Collection Variables：

| 變數 | 值 |
| --- | --- |
| `baseUrl` | `http://localhost:3000/api` |
| `schoolCode` | `postman-school` |
| `roleId` | 暫時留空 |

Collection 的 Authorization 選擇 **No Auth**。有 JSON 的請求，Body 選擇 **raw → JSON**，使用 `Content-Type: application/json`。

登入後 Postman 會保存 Cookie，後續請求使用 Cookie 驗證，不需要手動填 Bearer Token。不要停用 Cookie jar，所有請求統一使用 `localhost`，不要混用 `127.0.0.1`。

開始測試未登入情況前，先清除 Postman 中 `localhost` 的舊登入 Cookie，或先呼叫 logout。

## 3. 按順序測試 routes

| 順序 | Method | URL | 預期 |
| --- | --- | --- | --- |
| 1 | GET | `{{baseUrl}}/health` | 200，服務正常 |
| 2 | GET | `{{baseUrl}}/auth/me` | 未登入時 401 |
| 3 | POST | `{{baseUrl}}/login` | 200，設定 Cookie |
| 4 | GET | `{{baseUrl}}/auth/me` | 200，自己的學校及帳戶 |
| 5 | GET | `{{baseUrl}}/users` | 200，只顯示同校使用者 |
| 6 | POST | `{{baseUrl}}/import/roles` | 200，新增角色 |
| 7 | GET | `{{baseUrl}}/roles` | 200，取得角色 ID |
| 8 | PATCH | `{{baseUrl}}/update/roles` | 200，修改角色名稱 |
| 9 | POST | `{{baseUrl}}/import/users` | 200，新增教師帳戶 |
| 10 | DELETE | `{{baseUrl}}/update/roles/{{roleId}}` | 409，角色已有使用者 |
| 11 | POST | `{{baseUrl}}/logout` | 200，清除 Cookie |
| 12 | GET | `{{baseUrl}}/auth/me` | 401，確認已登出 |

GET、DELETE 及 logout 不需要 Body。

### 登入：POST `/login`

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "postman-admin",
  "password": "PostmanTest123!"
}
```

登入回應包含使用者資料，JWT 透過 HttpOnly Cookie 傳送，不會在 JSON 中回傳 token。預設 Cookie 與 JWT 有效期為 12 小時。

### 新增角色：POST `/import/roles`

```json
{
  "roleName": "PM Teacher"
}
```

回應的 `data.roleCode` 為 `pm_teacher`。將 `data.roleId` 填入 Collection 的 `roleId` 變數。

也可以在此請求的 post-response script 加入以下程式，自動保存 ID：

```javascript
pm.test('Role created successfully', function () {
  pm.response.to.have.status(200);
  const body = pm.response.json();
  pm.expect(body.data.roleId).to.be.a('number');
  pm.collectionVariables.set('roleId', body.data.roleId);
});
```

### 修改角色：PATCH `/update/roles`

```json
{
  "id": {{roleId}},
  "roleName": "Postman Teacher"
}
```

`roleId` 由 Postman 替換為數字，因此不要加引號。修改名稱後，角色代碼仍是 `pm_teacher`。

### 新增／更新教師：POST `/import/users`

```json
{
  "userCode": "postman-teacher",
  "chiName": "測試教師",
  "engName": "Postman Teacher",
  "role": "pm_teacher",
  "password": "TeacherTest123!",
  "isActive": true
}
```

同校相同 `userCode` 會更新既有資料及密碼。管理員帳戶必須使用本機腳本建立或管理，不能透過此 API 匯入。

## 4. 失敗及權限測試

| 操作 | 預期 |
| --- | --- |
| 登入使用錯誤密碼或不存在的學校 | 401 |
| 登入缺少 `schoolCode` | 400 |
| 登出後查看 `/users` | 401 |
| 教師登入後查看 `/users` | 403 |
| 教師新增、修改或刪除角色 | 403 |
| 管理員修改／刪除內建 `admin` 角色 | 403 |
| 新增使用者時填不存在的角色 | 400 |
| 刪除不存在的角色 ID | 404 |
| 重複匯入相同使用者或角色 | 200，更新既有資料 |

測試教師權限時，先登出管理員，再登入：

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "postman-teacher",
  "password": "TeacherTest123!"
}
```

要測試成功刪除角色，先重新登入管理員，另建一個未分配給使用者的角色，例如 `PM Temporary`，再使用其 ID 呼叫 DELETE，應得到 200。不要使用已有教師帳戶引用的角色。

## 5. 跨校隔離測試

在另一個終端從專案根目錄執行：

```powershell
cd backend
node scripts/create-user.js postman-admin "PostmanTest123!" "第二校管理員" super_admin postman-school-b
```

1. 以 `schoolCode: postman-school-b` 登入，建立一個自訂角色並記下其 ID。
2. 登出，改以 `schoolCode: postman-school` 登入。
3. 查看 `/users` 及 `/roles`，應只看到第一校資料。
4. 以第一校管理員修改或刪除第二校的角色 ID，應得到 404。

Postman 同一網域的登入 Cookie 會隨重新登入而更換，請依序切換學校。兩校均可使用相同的帳戶及角色代碼。

## 6. 本機 Token 測試 route

```http
GET {{baseUrl}}/test/generate-token/admin
```

只限 localhost 及非 production 環境。角色支援 `teacher`、`observer`、`admin`、`super_admin`；其他值回傳 400。

此 route 回傳的是 `default` 學校測試 Token，有效期 1 小時，與上述 `postman-school` Cookie 流程分開使用。若要測試此 Token，在獨立請求設定 Authorization 為 Bearer Token，再填入回傳的 `token`，避免與既有 Cookie 混用。

## 7. 執行整組測試

把請求按上述順序儲存到 Collection，再使用 Collection Runner 執行。需要 ID 的請求，先保存或自動擷取新增角色回應中的 ID。權限及跨校測試應另外分組，明確安排登入／登出次序。

本專案亦提供自動測試，在根目錄執行：

```powershell
npm test
npm run test:browser
npm run test:all
```

詳細範圍見 [E2E 測試文件](backend/e2eTests/README.md)。Postman 手動測試會修改目前後端連接的資料庫；自動測試則使用獨立測試資料庫。

## 參考

- [Postman Cookie 管理](https://learning.postman.com/docs/use/send-requests/response-data/cookies/)
- [Postman Collection Runner](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/running-collections/intro-to-collection-runs)
