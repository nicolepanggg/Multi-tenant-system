# API 清單

本清單依目前後端路由整理。測試流程見 [學校帳戶教學](create_account.md) 及 [Developer 教學](developer_control.md)。

## 網址、身份與參數

```text
baseUrl = http://localhost:3000/api
```

以下表格已包含 `/api`，直接在路徑前加上 `http://localhost:3000` 即可。若使用 Postman 的 `{{baseUrl}}`，請移除表格路徑開頭的 `/api`，避免重複。

| 路由參數 | 範例 | 意義 |
| --- | --- | --- |
| `:schoolCode` | `octopus-school` | 學校代碼，不是數字 school ID |
| `:userCode` | `t000001` | 用戶登入代碼 |
| `:roleCode` | `teacher` | 角色代碼 |
| `:id` | `123` | 角色的數字 ID，由 GET /roles 取得 |
| `:code`、`:templateCode` | `tpl_activity` | Template 代碼 |

實際 URL 請以真實值取代參數，不保留冒號。登入使用 HttpOnly Cookie；Postman 可選 No Auth 並啟用 Cookie jar。Bearer Token 亦可使用，後端優先驗證 Authorization Header 中的 Token。同一 Cookie jar 切換帳戶會取代之前的登入。

表格中的 `—` 表示不需 Body，Postman 選 none；JSON Body 選 raw → JSON。

## 1. 共用 API

| Method | 路徑 | 權限 | Body | 用途 |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | 不需登入 | — | 檢查服務 |
| GET | `/api/auth/me` | 已登入 | — | 查看目前登入身份；Developer 管理操作另有帳戶啟用檢查 |
| GET | `/api/endpoints` | 已登入 | — | 依登入角色列出 API；Developer 顯示完整目錄 |
| POST | `/api/logout` | 不需登入 | — | 清除登入 Cookie；不撤銷另外保存的 Bearer Token |

## 2. 學校帳戶使用

登入後可使用 `GET http://localhost:3000/api/endpoints` 查看 API 清單，不需 Body。一般角色只看到共用及一般學校 API；admin、super_admin 另包含學校管理 API；啟用的 Developer 帳戶看到完整目錄。本機測試端點僅在 Developer 從本機、非 production 查詢時列出。

```json
{
  "success": true,
  "data": [
    {
      "method": "GET",
      "path": "/api/templates",
      "description": "查看目前角色可使用的 Template",
      "access": "school",
      "scope": "school"
    }
  ]
}
```

以上僅示範其中一項。scope 區分 common、school、developer、developer-school、test；access 表示登入／權限條件。Developer 看到學校 API 是供查閱，其平台 Cookie 不會因此取得校內角色權限，管理指定學校請使用 developer-school 路徑。列出 Template API 也不代表已取得某個 Template 的使用權；所有端點仍會自行驗證。

「學校管理員」指 admin、super_admin。學校範圍取自驗證後的登入身份，不能以 Body 或 Query 切換成其他學校。

### 登入、用戶及角色

| Method | 路徑 | 權限 | JSON Body 範例 | 用途 |
| --- | --- | --- | --- | --- |
| POST | `/api/login` | 不需登入 | `{"schoolCode":"octopus-school","userCode":"administrator","password":"YOUR_PASSWORD"}` | 學校帳戶登入 |
| GET | `/api/users` | 學校管理員 | — | 列出本校用戶，不包含密碼雜湊 |
| POST | `/api/import/users` | 學校管理員 | `{"userCode":"t000001","chiName":"教師甲","engName":"Teacher A","role":"teacher","password":"YOUR_PASSWORD","isActive":true}` | 新增／更新本校一般用戶；支援單一 JSON、JSON 陣列及 multipart file (.xlsx/.json)，每批 1–200 筆，不能建立／更新受保護管理員 |
| PATCH | `/api/users/:userCode/password` | 學校管理員 | `{"password":"YOUR_NEW_PASSWORD"}` | 只重設本校一般用戶密碼，保留其他資料，撤銷該用戶舊登入 |
| GET | `/api/roles` | 本校已登入用戶 | — | 列出本校角色，含 roleId、roleCode、roleName、roleName_chi、isProtected |
| POST | `/api/import/roles` | 學校管理員 | `{"roleCode":"teacher","roleName":"Teacher","roleName_chi":"教師"}` | 按本校 roleCode 新增／更新；支援單筆或 1–200 筆陣列 |
| PATCH | `/api/update/roles` | 學校管理員 | `{"id":123,"roleName":"Class Teacher","roleName_chi":"班主任"}` | 更新自訂角色名稱，保留 roleCode |
| DELETE | `/api/update/roles/:id` | 學校管理員 | — | 刪除本校未被用戶使用的自訂角色；自動清除其手動 Template 授權 |

roleName 必填；roleName_chi 選填，省略時保留既有中文名稱，null 或空字串可清空。匯入角色若省略 roleCode，會由 roleName 轉小寫並將空白換成底線。admin、super_admin、developer-admin 不可透過角色 API 新增、改名或刪除。

用戶匯入以本校 userCode 識別，更新時須提供完整必填資料，並會更新密碼。若只要更新密碼，使用專用 PATCH API。一般用戶密碼更新後，舊 Cookie／Bearer Token 都會失效。

### Template 查詢及角色授權

| Method | 路徑 | 權限 | JSON Body 範例 | 用途 |
| --- | --- | --- | --- | --- |
| GET | `/api/school/templates` | 學校管理員 | — | 查看本校已開通的 Template，roleCodes 顯示有權使用的本校角色 |
| GET | `/api/templates` | 本校已登入用戶 | — | 列出該用戶可使用的 Template |
| GET | `/api/templates/:code` | 本校已登入且有使用權 | — | 查看指定 Template 的代碼及名稱，無權時 403 |
| PUT | `/api/roles/by-code/:roleCode/templates/:templateCode` | 學校管理員 | — | 新增單項手動授權，保留其他授權 |
| DELETE | `/api/roles/by-code/:roleCode/templates/:templateCode` | 學校管理員 | — | 移除單項手動授權，保留其他授權 |
| PUT | `/api/roles/by-code/:roleCode/templates` | 學校管理員 | `{"templateCodes":["tpl_activity"]}` | 完整替換角色手動授權清單；[] 清除全部手動授權 |
| PUT | `/api/roles/:id/templates` | 學校管理員 | `{"templateCodes":["tpl_activity"]}` | 以數字角色 ID 完整替換手動授權清單 |

Template 必須已向本校開通，角色亦須屬於本校。admin、super_admin 自動取得本校已開通的全部 Template 使用權；其他角色需要手動授權。單項 PUT／DELETE 可重複執行，角色存在時移除未授權項目也回傳 200。移除管理員的手動授權不會撤銷其自動權限。

Template API 管理代碼、名稱及授權；活動資料由下列 API 處理，固定使用 tpl_activity 權限，不是動態建立資料表。

### 活動資料（tpl_activity）

| Method | 路徑 | 權限 | Body／用途 |
| --- | --- | --- | --- |
| GET | `/api/activities` | 已登入且有 tpl_activity 使用權 | 本校全部活動；limit 預設 50、最多 200，offset 預設 0 |
| GET | `/api/activities/:id` | 已登入且有 tpl_activity 使用權 | 本校指定活動；跨校 ID 回傳 404 |
| POST | `/api/import/activities` | 學校管理員且本校已開通 tpl_activity | `{"titleEn":"Reading Day","titleZh":"閱讀日","descriptionEn":"School reading event","descriptionZh":"全校閱讀活動","academicYear":"2026/27","period":"1","sourceType":"manual","details":{"venue":"禮堂"}}`；單筆新增，成功 201 |
| PATCH | `/api/activities/:id` | 學校管理員且本校已開通 tpl_activity | `{"titleEn":"Reading Week","titleZh":"閱讀週","details":{"venue":"圖書館"}}`；只更新提供的業務欄位，details 整個替換 |
| DELETE | `/api/activities/:id` | 學校管理員且本校已開通 tpl_activity | 無 Body；永久刪除本校指定活動；仍有參與紀錄時回傳 409 |

一般角色可讀本校全部活動，需角色授權；admin、super_admin 沿用自動授權。URL 的 `:id` 仍使用數字 `data.id`，不能直接換成 UUID。

| API 欄位 | SQLite 欄位 | 規則 |
| --- | --- | --- |
| titleEn | title_en | 新增必填，去除首尾空白後不可為空，最多 255 字元 |
| titleZh | title_zh | 選填，預設空字串，最多 10000 字元 |
| descriptionEn / descriptionZh | description_en / description_zh | 選填，各預設空字串，各最多 10000 字元 |
| academicYear / period | academic_year / period | 選填，省略預設空字串；提供時須為非空字串，各最多 100 字元 |
| sourceType | source_type | 選填，預設 manual；提供時須為非空字串，最多 100 字元 |
| details | details | JSON 物件，預設 {}；資料庫以 JSON TEXT 儲存 |

舊輸入 `title`、`description` 仍分別接受為英文欄位的別名；新請求請使用上述欄位，避免同時提供別名與新名稱。回應使用新名稱，不再包含活動的 `userCode`。新增時 `schoolCode`、`author`、`updatedBy` 取自登入身份，`activityCode` 由後端自動產生 UUID。修改保留 author、schoolCode 及 activityCode，updatedBy 記錄最後修改者；Body 不能指定這些識別及操作紀錄欄位。

單筆新增、查詢及修改回傳 `{ "success": true, "data": { ... } }`。data 包含 `id`、`activityCode`、`schoolCode`、`author`、`updatedBy`、上述業務欄位及 `createdAt`、`updatedAt`；details 還原為 JSON 物件。列表另回傳 total、limit、offset，依 id 由新到舊排序。

`activity_list` 使用 `(school_code, activity_code)` 連接 activity，沒有 activity_id。activity_code 與所連接活動的代碼相同，參與帳戶、author 及 updated_by 均須屬於同校；`UNIQUE (school_code, activity_code, user_code)` 防止同一帳戶重複加入。school_code 本身不是 UNIQUE。已有名單的活動須先移除參與紀錄才可刪除。

### 活動參與名單（tpl_activity）

名單路徑使用活動的 `activityCode`（新活動為 UUID）；舊活動代碼亦可使用。`:participantId` 是 activity_list 的數字 id。

| Method | 路徑 | 權限／Body |
| --- | --- | --- |
| GET | `/api/activities/by-code/:activityCode/participants` | 有 tpl_activity 使用權；limit 預設 50、最多 200，offset 預設 0 |
| GET | `/api/activities/by-code/:activityCode/participants/:participantId` | 查看可存取紀錄、審批名單及歷史 |
| POST | `/api/activities/by-code/:activityCode/participants` | manage 權限；只接受 `{"userCode":"s001"}`；建立名單不需審批，成功 201 |
| PATCH | `/api/activities/by-code/:activityCode/participants/:participantId` | 本人／指定填寫者儲存 `{"impression":"感想","media":"/path/photo.jpg"}`；或有 grade 權限者儲存 `{"score":80}`，兩者分開提交 |
| DELETE | `/api/activities/by-code/:activityCode/participants/:participantId` | manage 權限；只可刪除未提交、未評分草稿 |

所有操作須登入、本校已開通 tpl_activity 且角色有使用權。新增 userCode 必須是現存同校帳戶，重複加入為 409，跨校／不存在為 404。學生角色亦須獲 tpl_activity 授權。admin／super_admin 自動擁有工作流程權限；其他角色由管理員設定：

| Method | 路徑 | Body／用途 |
| --- | --- | --- |
| GET | `/api/activity/roles/:roleCode/permissions` | 管理員查看角色權限 |
| PUT | `/api/activity/roles/:roleCode/permissions` | 管理員完整替換 `{"permissions":["manage","grade","submit"]}`；[] 撤銷 |

manage 管理學生名單及指定填寫者；grade 評分及退回成果；submit 提交評分。這些權限不取代 tpl_activity，亦不會自動授予審批權。所有工作流程寫入都使用 transaction；status 不能直接修改。未知 Body 欄位回傳 400。

以下路徑以 `P = /api/activities/by-code/:activityCode/participants/:participantId` 表示：

| Method | 路徑 | Body／權限及結果 |
| --- | --- | --- |
| PUT | `P/contributors` | `{"userCodes":["helper01"]}`；manage 權限；草稿時指定額外同校啟用帳戶，學生本人自動有填寫權 |
| PUT | `P/approvers` | `{"userCodes":["teacher02","teacher03"]}`；只限管理員；指定同校啟用且有 tpl_activity 使用權的審批人；[] 表示不需審批 |
| POST | `P/submit-content` | 無 Body 或 {}；學生本人／指定填寫者；感想或 media 至少一項非空，提交後鎖定內容 |
| POST | `P/return-content` | `{"comment":"請補充內容"}`；grade 權限；退回成果並設 status=0，須重新提交及儲存分數 |
| POST | `P/submit-grade` | 無 Body 或 {}；submit 權限；有審批人設 status=2，無人設 status=3 |
| POST | `P/withdraw-grade` | 無 Body 或 {}；原評分提交者且仍有 submit 權限；只可撤回待審紀錄，設 status=1 |
| POST | `P/approve` | 無 Body 或 `{"comment":"同意"}`；本輪指定審批人；全部批准後 status=3 |
| POST | `P/reject` | `{"comment":"請重核分數"}`，原因必填；本輪指定審批人；設 status=1，重新提交會建立新一輪審批 |

submissionStatus 為 draft／submitted，與評分 status 分開。status：0 未評分、1 評分草稿、2 待審、3 已發布。成果 submitted 後不能改感想／media；評分只可在成果已提交且 status=0/1 時修改，儲存後為 1。status=2/3 鎖定分數及審批名單。退回成果只接受 status=0/1；待審時須先駁回或由原提交者撤回。已發布紀錄在此版本不可重開。學生不能修改分數；不能評分或批准自己的學生紀錄，評分提交者不能同時為審批人。每輪審批決定及操作事件保留為歷史，不沿用上輪批准。只有管理員可清空審批名單，避免提交者自行跳過審批。

schoolCode、author、updatedBy 由登入身份決定；activityCode 由 URL 決定。score 為 JSON 安全整數，尚未限定正負範圍。impression／media 為最多 10000 字元的字串，去除首尾空白，預設空字串；PATCH 省略保留，空字串清空。media 仍儲存路徑或連結，未提供實際檔案上傳。

名單回應包含原識別、分數、感想、media、時間欄位，以及 submissionStatus、submissionAt、gradeSubmittedBy、gradeSubmittedAt、approvalRound、legacyStatus。單筆 GET 及寫入回應另含 contributors、approvers、approvals（各輪決定）、events（操作者、操作、原因、時間）。列表回傳 data、total、limit、offset；管理員／有工作流程權限角色可看本校全部，其他角色只可看自己／指定填寫／指定審批的紀錄及已發布紀錄。展示使用 `?published=true`，只回傳 status=3；仍須登入及 tpl_activity 使用權，並非公開網站端點。無存取權 403，狀態鎖定／重複操作 409，輸入無效 400。目前未提供 Developer 名單端點或批次匯入。

後端啟動時保留舊活動及既有 activity_code，舊 title／description 轉入英文欄位；舊 activity_list.activity_id 自動轉為對應 activity_code。加入工作流程時，保留舊分數、感想及媒體，舊 status 存入 legacy_status，紀錄重設 status=0、submission_status=draft，須重新走提交流程，不會把舊狀態直接視為已審批。升級可重複執行，不重設已有工作流程紀錄。

## 3. Developer 使用

Developer 帳戶獨立於學校，角色為 developer-admin。除登入外，下列管理 API 均要求已驗證且仍啟用的 Developer 帳戶；學校 admin、super_admin 不可使用。

### 平台及學校開通管理

| Method | 路徑 | JSON Body 範例 | 用途 |
| --- | --- | --- | --- |
| POST | `/api/developer/login` | `{"userCode":"developer-admin","password":"YOUR_PASSWORD"}` | Developer 登入，不需 schoolCode |
| GET | `/api/developer/schools` | — | 列出所有學校 |
| POST | `/api/developer/import/schools` | `{"school_code":"school-a","school_name_chi":"學校甲","school_name_eng":"School A"}` | 按 school_code 新增／更新名稱；支援單筆或 1–200 筆陣列，建立學校基本角色 |
| PATCH | `/api/developer/schools/:schoolCode` | `{"status":0}` | 0 停用、1 啟用學校 |
| GET | `/api/developer/templates` | — | 查看全平台 Template |
| POST | `/api/developer/import/templates` | `{"templateCode":"tpl_activity","templateName":"活動紀錄"}` | 按 templateCode 新增／更新全平台 Template；單一物件 |
| DELETE | `/api/developer/templates/:code` | — | 刪除全平台 Template，同步清除相關學校及角色授權 |
| GET | `/api/developer/school-templates` | — | 列出所有學校授權，回傳 school_code、template_code |
| PUT | `/api/developer/schools/:schoolCode/templates/:code` | — | 向指定學校開通既有 Template |
| DELETE | `/api/developer/schools/:schoolCode/templates/:code` | — | 撤銷學校開通權，資料庫自動清除該校相關角色授權 |
| GET | `/api/developer/activities` | — | 跨校活動清單；可用 schoolCode 篩選，limit／offset 分頁 |
| GET | `/api/developer/activities/:id` | — | 跨校查看單筆活動，不受學校停用或 Template 開通限制 |

活動的 Developer 功能目前只提供查詢，沒有 Developer 新增／修改／刪除或 `/developer/schools/:schoolCode/activities` 路徑。每次查詢仍會驗證 Developer 帳戶啟用狀態。

學校 school_name_eng 選填，更新時省略保留原值，null 或空字串清空。舊欄位 schoolCode、schoolNameChi（或 schoolName）、schoolNameEng 仍支援。重新開通學校 Template 不會恢復舊手動角色授權，但 admin、super_admin 自動恢復使用權。

### 指定學校的用戶、角色及授權管理

下列 URL 的 schoolCode 指定操作學校。Body 格式與學校 API 相同，資料範圍以 URL 為準。

| Method | 路徑 | JSON Body 範例 | 用途 |
| --- | --- | --- | --- |
| GET | `/api/developer/schools/:schoolCode/users` | — | 查看指定學校用戶 |
| POST | `/api/developer/schools/:schoolCode/import/users` | `{"userCode":"administrator","chiName":"管理員","role":"admin","password":"YOUR_PASSWORD","isActive":true}` | 新增／更新用戶；Developer 亦可管理該校 admin、super_admin |
| PATCH | `/api/developer/schools/:schoolCode/users/:userCode/password` | `{"password":"YOUR_NEW_PASSWORD"}` | 只重設一般用戶密碼；此專用 API 同樣拒絕受保護帳戶 |
| GET | `/api/developer/schools/:schoolCode/roles` | — | 查看指定學校角色 |
| POST | `/api/developer/schools/:schoolCode/import/roles` | `{"roleCode":"teacher","roleName":"Teacher","roleName_chi":"教師"}` | 單筆／批次新增或更新自訂角色 |
| PATCH | `/api/developer/schools/:schoolCode/update/roles` | `{"id":123,"roleName":"Class Teacher","roleName_chi":"班主任"}` | 修改指定學校的自訂角色名稱 |
| DELETE | `/api/developer/schools/:schoolCode/update/roles/:id` | — | 刪除指定學校未被用戶使用的自訂角色 |
| GET | `/api/developer/schools/:schoolCode/school/templates` | — | 查看該校已開通 Template 及 roleCodes |
| PUT | `/api/developer/schools/:schoolCode/roles/by-code/:roleCode/templates/:templateCode` | — | 新增該校角色的單項手動授權 |
| DELETE | `/api/developer/schools/:schoolCode/roles/by-code/:roleCode/templates/:templateCode` | — | 移除該校角色的單項手動授權 |
| PUT | `/api/developer/schools/:schoolCode/roles/by-code/:roleCode/templates` | `{"templateCodes":["tpl_activity"]}` | 以代碼完整替換該校角色的手動授權 |
| PUT | `/api/developer/schools/:schoolCode/roles/:id/templates` | `{"templateCodes":["tpl_activity"]}` | 以 ID 完整替換該校角色的手動授權 |
| GET | `/api/developer/schools/:schoolCode/templates` | — | 共用路由提供的角色可用清單；依目前 Developer 角色計算，不代表全校清單 |
| GET | `/api/developer/schools/:schoolCode/templates/:code` | — | 共用路由仍檢查目前角色使用權；通常回傳 403，平台查詢請用 /api/developer/templates |

最後兩條由共用 Template 路由提供；Developer 平台身份不是校內角色，查看全校開通清單應使用 `/api/developer/schools/:schoolCode/school/templates`。

## 4. 批次匯入回應

用戶匯入、角色匯入及 Developer 學校匯入支援 1–200 筆陣列，每筆獨立儲存。失敗只回滾該筆，回傳 HTTP 200 及統計；全部成功時省略 report。用戶另支援 Excel／JSON 檔案上傳，詳見下方用戶批次匯入說明；角色及學校匯入不支援 Excel。以下為角色範例：

```json
{
  "success": false,
  "total": 3,
  "created": 1,
  "updated": 1,
  "failed": 1,
  "report": [
    {
      "row": 3,
      "roleCode": "admin",
      "success": false,
      "reason": "Protected role codes cannot be imported"
    }
  ],
  "requestId": "請求識別碼"
}
```

學校匯入 report 使用 school_code 識別失敗學校；row 由 1 開始。角色尚未取得有效代碼前驗證失敗時 roleCode 可能為 null。相同批次重複識別代碼的後續項目會失敗。空陣列、超過上限或整份 JSON 無法解析時回傳 400，不進入逐筆處理。

## 5. 本機開發測試專用

| Method | 路徑 | Body | 限制 |
| --- | --- | --- | --- |
| GET | `/api/test/generate-token/:role` | — | 僅本機及非 production；role 可為 teacher、observer、admin、super_admin |

回傳 default 學校的測試 Bearer Token，有效期 1 小時。這不是帳戶建立或正常登入 API。

## 6. 常見狀態與功能範圍

| HTTP | 意義 |
| --- | --- |
| 200 | 操作成功，或批次已處理；批次仍須檢查 failed／report |
| 400 | Body／參數無效或 JSON 格式錯誤 |
| 401 | 未登入、登入資料錯誤、帳戶／學校停用，或密碼更新後舊登入失效 |
| 403 | 無管理／Template 權限，或操作受保護帳戶／角色 |
| 404 | 指定學校、角色或用戶不存在於操作範圍，或 API 路徑不存在 |
| 409 | 刪除仍被用戶使用的角色；其他外鍵衝突也可能阻止刪除 |
| 429 | 登入請求超過限流 |
| 500 | 非預期後端錯誤，可用 requestId 對照日誌 |

目前沒有刪除學校／用戶、一般用戶自行修改密碼或 HTTP 建立 Developer 帳戶的 API。用戶可透過完整匯入設定 isActive 為 false；學校透過 status 停用。Developer 帳戶使用本機 create-developer.js 建立，見 Developer 教學。

### 用戶批次匯入：POST `/api/import/users`

保留原有單一 JSON 物件及回應格式。批次可直接送出 `application/json` 陣列：

```json
[
  {"userCode":"t001","chiName":"教師甲","role":"teacher","password":"YOUR_PASSWORD","isActive":true},
  {"userCode":"t002","chiName":"教師乙","role":"teacher","password":"YOUR_PASSWORD"}
]
```

亦可用 `multipart/form-data`，欄位 `file` 上傳 `.xlsx` 或內容為 JSON 陣列的 `.json` 檔案，檔案上限 2 MiB。不支援舊版 `.xls`。

Excel 只讀第一個工作表，第一列為欄位名稱：`userCode`（或 `userId`）、`chiName`、`role`、`password` 為必填欄位；`engName`、`isActive` 為選填。帳號及密碼請使用文字儲存格，以保留前導零。`isActive` 可填 TRUE/FALSE 或 1/0，留空預設 true。空白行略過；不支援額外或重複欄位名稱。

每批 1–200 筆，重複 userCode 的後續列會失敗。帳號只會建立／更新於登入者學校；角色必須已存在於該校，管理員帳號仍受原有權限限制。更新會重設密碼、遞增 session_version，原有登入將失效。

每列使用獨立交易，失敗不影響其他列。批次回傳 HTTP 200：

```json
{"success":false,"total":2,"created":1,"updated":0,"failed":1,"report":[{"row":2,"userCode":"t002","success":false,"reason":"role does not exist"}],"requestId":"..."}
```

`report` 只列失敗資料，全數成功時省略。JSON 的 row 從 1 開始；Excel 使用實際工作表行號（資料通常從第 2 行開始）。無效檔案、空批次、超過筆數或檔案大小限制回傳 400。所有列均失敗時也回傳 200，請檢查 success 和 failed。
