 # 活動成果提交、評分及審批流程

本文件記錄目前後端已實作的流程，以及可逐步執行的 Postman 測試。檔名沿用 `submition_workflow.md`。

## 1. 流程與狀態

```mermaid
flowchart TD
  A[老師建立學生名單] --> B[學生或指定帳戶儲存感想及媒體]
  B --> C[提交成果並鎖定內容]
  C --> D[老師評分並儲存]
  D --> E[提交評分]
  E --> F{有指定審批人？}
  F -->|沒有| I[已發布：status 3]
  F -->|有| G[等待審批：status 2]
  G -->|全部批准| I
  G -->|任何一人駁回| D
  G -->|原提交者撤回| D
  C -->|老師退回成果| B
  D -->|老師退回成果| B
```

成果提交與評分使用兩個獨立狀態，不直接讓前端指定狀態值。

| 階段 | submissionStatus | status | 說明 |
| --- | --- | --- | --- |
| 建立名單／填寫成果 | draft | 0 | 名單不需審批；可儲存內容草稿 |
| 學生已提交 | submitted | 0 | 感想及媒體已鎖定，尚未評分 |
| 老師儲存分數 | submitted | 1 | 評分草稿，可修改分數 |
| 老師提交，有審批人 | submitted | 2 | 分數及審批名單鎖定 |
| 全部批准／沒有審批人直接提交 | submitted | 3 | 已發布，目前不可重開 |
| 審批駁回／原提交者撤回 | submitted | 1 | 可修正分數並重新提交 |
| 老師退回成果 | draft | 0 | 學生修正後重新提交，老師須重新儲存分數 |

退回成果會保留既有文字、媒體及分數，但原分數不代表已完成本次評分；必須再儲存分數才能 submit-grade。

## 2. 權限及鎖定規則

所有名單及工作流程 API 都要求：帳戶已登入、學校已開通 `tpl_activity`、登入角色有該 Template 使用權。學生和指定填寫者也不例外。

| 身份／權限 | 可以操作 |
| --- | --- |
| admin／super_admin | 自動具有 manage、grade、submit；設定角色權限及審批名單 |
| manage | 建立學生名單、指定額外填寫者、刪除未提交且未評分草稿 |
| grade | 成果提交後評分、將成果退回學生修改 |
| submit | 提交評分；原提交者可以撤回待審評分 |
| 學生本人／指定填寫者 | 儲存及提交該筆感想／media |
| 指定審批人 | 批准或駁回該筆紀錄的當前審批輪次 |

工作流程權限與 Template 使用權分開設定，兩者都要有。manage／grade／submit 不會自動授予審批權；指定審批人不需要有這三項權限，但必須有 Template 使用權。

- 成果提交後，感想、media 及指定填寫者名單鎖定。老師不能只憑評分權代改學生內容。
- 待審及已發布時，分數及審批名單鎖定。
- 只有管理員可設定或清空審批名單，避免提交者自行跳過審批。
- 不能評分、提交或批准自己的學生紀錄；評分提交者不能同時是指定審批人。
- 駁回與退回成果必須填寫原因。重新提交評分會建立新輪次，所有審批人重新批准。
- 一般帳戶只可看本人、指定填寫、指定審批及已發布紀錄；管理員及有工作流程權限的角色可看本校全部。
- `?published=true` 只顯示 status=3，仍須登入及 Template 使用權，不是匿名公開頁面。

## 3. 資料表及欄位

| 資料表 | 用途 |
| --- | --- |
| activity | 活動主檔；新 activity_code 為後端產生的 UUID |
| activity_list | 每位學生的參與、成果及分數紀錄 |
| activity_role_permissions | 各校角色的 manage／grade／submit 權限 |
| activity_list_contributors | 額外指定的成果填寫帳戶 |
| activity_list_approvers | 管理員設定的審批人名單 |
| activity_list_approvals | 各輪審批人、pending／approved／rejected 決定、評語及時間 |
| activity_list_events | 操作者、操作、原因及時間 |

activity_list 透過 `(school_code, activity_code)` 連接活動，透過 `(school_code, user_code)` 連接學生帳戶。同一學生每個活動只能有一筆紀錄。審批及指定人員表以 `(school_code, activity_list_id)` 連接個別學生紀錄，不只連接整個活動。

API 使用 camelCase，資料庫使用 snake_case：

| API 欄位 | 資料庫欄位 | 用途 |
| --- | --- | --- |
| id | id | participantId，參與紀錄主鍵，不是 user_code |
| activityCode | activity_code | 所屬活動 UUID／既有活動代碼 |
| userCode | user_code | 學生帳戶代碼 |
| submissionStatus／submissionAt | submission_status／submission_at | 成果狀態及提交時間 |
| status／score | status／score | 評分階段及分數 |
| impression／media | impression／media | 感想及媒體路徑／連結 |
| gradeSubmittedBy／gradeSubmittedAt | grade_submitted_by／grade_submitted_at | 評分提交者及時間 |
| approvalRound | approval_round | 評分提交輪次 |
| legacyStatus | legacy_status | 升級前舊狀態，僅作參考 |

impression／media 為最多 10000 字元的字串，去除首尾空白；草稿 PATCH 省略時保留，傳空字串可清空。score 是 JSON 安全整數，尚未限制業務分數範圍。media 目前只儲存文字連結／路徑，沒有實際檔案上傳 API。

## 4. Postman 測試準備

### 4.1 啟動與帳戶

從專案根目錄啟動：

```powershell
npm run dev:backend
```

使用獨立測試學校及帳戶。可按 [帳戶建立教學](create_account.md) 建立學校管理員，按 [Developer 教學](developer_control.md) 向該校開通 tpl_activity。

本測試使用以下同校帳戶；登入密碼替換為實際測試密碼，不要假設範例帳戶已存在：

| userCode | role | 測試用途 |
| --- | --- | --- |
| administrator | admin 或 super_admin | 設定權限、活動及審批人 |
| teacher01 | teacher | 建立名單、評分及提交 |
| teacher02 | reviewer | 審批人一 |
| teacher03 | reviewer | 審批人二 |
| s001 | student | 主要學生 |
| s002 | student | 測試無審批發布、草稿刪除等支線 |
| helper01 | student | 額外指定填寫者 |
| outsider01 | student | 未被指定，用於權限測試 |

建議 reviewer 使用獨立角色，以驗證「沒有評分權也可審批」。以管理員登入後，可用 POST `/api/import/roles` 建立 teacher、reviewer、student，再用 POST `/api/import/users` 建立帳戶；格式見 [API 文件](api_list.md)。帳戶須啟用。

### 4.2 Collection 變數與登入

| 變數 | 值／來源 |
| --- | --- |
| baseUrl | http://localhost:3000/api |
| schoolCode | 實際測試學校代碼，例如 octopus-school |
| loginUserCode | 每一步指定的操作者 |
| loginPassword | 該操作者的測試密碼 |
| activityId | 新活動回應 data.id，數字 |
| activityCode | 新活動回應 data.activityCode，UUID |
| participantId | 新名單回應 data.id，數字 |

每次操作前，先切換到該步要求的身份：

```http
POST {{baseUrl}}/login
```

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "{{loginUserCode}}",
  "password": "{{loginPassword}}"
}
```

預期 200。Authorization 選 No Auth，保持 Cookie jar 啟用；同一個 jar 再登入會取代前一身份。用 GET `{{baseUrl}}/auth/me` 確認身份。全部請求統一使用 localhost。JSON Body 選 raw → JSON；標示「無 Body」的操作選 none，亦可傳 `{}`。

### 4.3 管理員授權

以 administrator 登入，依序呼叫以下三個請求，均無 Body，預期 200：

```http
PUT {{baseUrl}}/roles/by-code/teacher/templates/tpl_activity
PUT {{baseUrl}}/roles/by-code/reviewer/templates/tpl_activity
PUT {{baseUrl}}/roles/by-code/student/templates/tpl_activity
```

再設定老師工作流程權限：

```http
PUT {{baseUrl}}/activity/roles/teacher/permissions
```

```json
{ "permissions": ["manage", "grade", "submit"] }
```

預期 200。GET 同一路徑確認三項權限。PUT 是完整替換，`{"permissions":[]}` 撤銷該角色的工作流程權限。

## 5. 主線測試：兩位老師全部批准才發布

以下將 `{{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}` 簡稱為 `P`。Postman 請使用完整 URL；P 不是實際 Collection 變數。

### 步驟 1：管理員建立活動

```http
POST {{baseUrl}}/import/activities
```

```json
{
  "titleEn": "Workflow Test",
  "titleZh": "提交審批測試",
  "academicYear": "2026/27",
  "period": "1"
}
```

預期 201。Post-response script：

```javascript
pm.test('Activity created', function () {
  pm.response.to.have.status(201);
  const data = pm.response.json().data;
  pm.collectionVariables.set('activityId', data.id);
  pm.collectionVariables.set('activityCode', data.activityCode);
});
```

### 步驟 2：teacher01 建立學生名單

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants
```

```json
{ "userCode": "s001" }
```

預期 201，data.status=0、data.submissionStatus=draft。新增只接受 userCode，不提交 status、score 或內容。

```javascript
pm.test('Roster created without approval', function () {
  pm.response.to.have.status(201);
  const data = pm.response.json().data;
  pm.expect(data.status).to.eql(0);
  pm.expect(data.submissionStatus).to.eql('draft');
  pm.collectionVariables.set('participantId', data.id);
});
```

### 步驟 3：指定填寫者及審批人

teacher01 呼叫 PUT `P/contributors`：

```json
{ "userCodes": ["helper01"] }
```

預期 200，contributors 包含 helper01，s001 本身不必加入此清單。

切換 administrator，呼叫 PUT `P/approvers`：

```json
{ "userCodes": ["teacher02", "teacher03"] }
```

預期 200，approvers 包含兩人。此時只是設定名單，approvals 尚無本輪審批紀錄。

### 步驟 4：學生或指定帳戶儲存成果

切換 s001，呼叫 PATCH `P`：

```json
{ "impression": "我學會與同學合作。", "media": "/uploads/workflow-test.jpg" }
```

預期 200，狀態維持 draft／0。此範例只是儲存媒體路徑，不會建立或上傳實際檔案。

可選：切換 helper01，PATCH `P` 的 impression，確認指定帳戶也可代填；再切回 s001。

### 步驟 5：學生提交成果

POST `P/submit-content`，無 Body。預期 200：

- submissionStatus=submitted，submissionAt 有值。
- status 仍為 0；這一步不會發布。
- 再 PATCH impression／media 應為 409。

### 步驟 6：teacher01 評分並儲存

PATCH `P`：

```json
{ "score": 80 }
```

預期 200，status=1、score=80。GET `P` 可確認內容及審批設定。

### 步驟 7：teacher01 提交評分

POST `P/submit-grade`，無 Body。預期 200：

- status=2、approvalRound=1、gradeSubmittedBy=teacher01。
- approvals 有兩筆本輪 pending 決定。
- 修改分數或管理員清空審批名單，均為 409。

### 步驟 8：teacher02 批准

切換 teacher02，POST `P/approve`：

```json
{ "comment": "同意評分。" }
```

預期 200，status 仍為 2。teacher02 本輪 decision=approved，teacher03 仍為 pending。

### 步驟 9：teacher03 批准並發布

切換 teacher03，POST `P/approve`，無 Body。預期 200、status=3，本輪兩筆決定都為 approved。GET `P` 檢查 events 包含 publish。

```http
GET {{baseUrl}}/activities/by-code/{{activityCode}}/participants?published=true
```

預期 200，包含該筆已發布紀錄；本校有 tpl_activity 使用權的 outsider01 也可查看。此版本已發布後不能重新修改內容或分數。

## 6. 支線測試

已發布的主線紀錄不要重用作草稿測試。各支線請建立新活動及名單，重新保存 activityCode、participantId；可重用相同學生帳戶。

| 情境 | 執行程序 | 預期 |
| --- | --- | --- |
| 沒有審批人 | 建立新名單，確認 approvers=[]；學生填寫及 submit-content；老師儲存 score、submit-grade | 直接 status=3 |
| 老師退回成果 | 在成果 submitted、status=0/1 時，老師 POST P/return-content，Body `{"comment":"請補充內容"}` | draft／0；內容保留，學生可修改及重新提交，老師須再儲存 score |
| 審批駁回 | 在 status=2，teacher02 POST P/reject，Body `{"comment":"請重核分數"}` | status=1；本輪 decision=rejected；其他人不能繼續批准此輪 |
| 重新審批 | 接上一步；老師修改 score，再 submit-grade | approvalRound 加 1；所有審批人重新 pending，舊決定保留 |
| 撤回評分 | status=2，原評分提交者 POST P/withdraw-grade，無 Body | status=1；可改分數。其他帳戶撤回為 403 |
| 待審時退回學生 | status=2，老師先 withdraw-grade 或審批人 reject，再由老師 return-content | 先回 status=1，再回 draft／0；直接 return-content 為 409 |
| 刪除未提交名單 | 新名單 draft／0，有 manage 權限者 DELETE P | 200；再次刪除為 404 |
| 刪除有名單的活動 | 管理員 DELETE /activities/{{activityId}} | 409；先移除可刪除的名單才可刪活動 |

## 7. 權限與錯誤測試

每個測試先建立符合所列階段的資料，否則可能先遇到其他狀態或權限錯誤。

| 測試 | 預期 HTTP |
| --- | --- |
| 無登入，GET 名單 | 401 |
| 登入但角色沒有 tpl_activity，GET 名單 | 403 |
| 學生 POST 建立名單 | 403 |
| 學生 PATCH 自己的 score | 403 |
| outsider01 PATCH 別人的成果 | 403 |
| 老師只有 grade，沒有被指定為 contributor，PATCH 學生成果 | 403 |
| 老師 PUT P/approvers（非管理員） | 403 |
| 管理員沒有被指定，POST P/approve | 403 |
| 成果還是 draft，老師 PATCH score | 409 |
| draft 且 impression／media 都空，學生 submit-content | 400 |
| PATCH status=3，或同時提交 score 及 impression | 400 |
| POST 名單附帶 score／status／impression 等非 userCode 欄位 | 400 |
| score 為字串、布林、小數或 null | 400 |
| impression／media 非字串或超過 10000 字元 | 400 |
| 同一活動重複加入 s001 | 409 |
| 將學生本人指定為審批人 | 400 |
| 將評分提交者設為審批人後，再由他 submit-grade | 409 |
| 已提交成果後再次 submit-content／修改內容 | 409 |
| 待審時修改分數／審批名單 | 409 |
| 當輪已批准者再次 approve | 409 |
| reject／return-content 未填寫有效 comment | 400 |
| 另一學校有權限的管理員操作此活動或 participantId | 404 |
| participantId 放在不同 activityCode 下查詢 | 404 |
| 沒有關係的一般帳戶 GET 未發布單筆 | 403；列表不包含該筆 |
| 已發布後修改／退回／刪除紀錄 | 409（操作者須具備相應操作身份） |

另可由管理員 PUT teacher permissions 為 `[]`，確認老師失去建立名單、評分及提交權；恢復後再繼續測試。撤銷角色 tpl_activity 後，該角色所有工作流程 API 應為 403。撤銷學校開通權後，管理員也會為 403；重新開通學校不會自動恢復原本已清除的手動角色 Template 授權，需重新授權。

## 8. 自動測試與升級驗證

從專案根目錄執行流程相關測試：

```powershell
node e2eTests/backend/activity-list.test.js
node e2eTests/backend/activity.test.js
node e2eTests/backend/endpoints.test.js
```

完整後端測試：

```powershell
npm --prefix backend test
```

測試使用獨立 SQLite 測試資料庫。流程測試包括多人全部批准、駁回後新輪次、無審批直接發布、撤回、權限撤銷、同校限制、內容鎖定及資料升級。

舊資料庫首次加入工作流程時，原 status 另存 legacy_status，紀錄重設 draft／0，保留學生、分數、感想及媒體，不直接視為已批准。後續啟動不應重設已升級紀錄。若手動驗證，請使用舊資料庫副本：啟動一次確認上述轉換，完成一筆新流程，再重啟確認狀態及 approvals／events 仍保留。

實作參考：[名單路由](backend/routes/activity-list.routes.js)、[schema](backend/db/schema.js)、[資料庫升級](backend/db/database.js)、[流程測試](e2eTests/backend/activity-list.test.js)、[API 文件](api_list.md)。
