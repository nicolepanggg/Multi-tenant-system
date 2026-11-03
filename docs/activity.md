# 活動與參與名單

本文件說明 `tpl_activity` 的活動查詢、修改、刪除、資料表關係及 Postman 參與名單操作。請先依照 [帳戶及 Postman 教學](create_account.md#活動資料-apitpl_activity) 登入及新增活動，並保存 `activityId`、`activityCode`；`baseUrl` 沿用該教學的 Collection 設定。

## 查詢本校活動

查詢本校活動（均不需 Body）：

```http
GET {{baseUrl}}/activities?limit=50&offset=0
GET {{baseUrl}}/activities/{{activityId}}
```

列表回傳 data、total、limit、offset，依 id 由新到舊排序；傳入其他學校的 schoolCode 不會改變本校查詢範圍，直接查其他學校活動 ID 回傳 404。

修改業務欄位，未提供的欄位保留；details 為完整替換，不是合併：

```http
PATCH {{baseUrl}}/activities/{{activityId}}
```

```json
{ "titleEn": "Reading Week", "titleZh": "閱讀週", "details": { "venue": "圖書館" } }
```

永久刪除本校指定活動，不需 Body：

```http
DELETE {{baseUrl}}/activities/{{activityId}}
```

成功回傳 200；如果 activity_list 尚有參與紀錄，回傳 409，須先移除參與紀錄。

## 活動與參與名單的資料表關係

activity 儲存活動資料，activity_list 儲存學生參與紀錄。兩表各自保留自增 id 主鍵，以 `(school_code, activity_code)` 複合外鍵連接；activity_list 的 activity_code 與對應活動相同，不再儲存 activity_id。school_code 不是單獨 UNIQUE，同校可以有多筆參與紀錄。

必須先有活動及同校帳戶，才可新增參與紀錄；`UNIQUE (school_code, activity_code, user_code)` 限制同一帳戶每個活動只能加入一次。名單建立不需審批。submissionStatus 表示學生成果的 draft／submitted；status 表示評分階段：0 未評分、1 評分草稿、2 待審、3 已發布。

## 在 Postman 管理參與名單

沿用新增活動時保存的 `activityCode`。所有操作須本校已開通 tpl_activity，登入角色亦須有使用權，包括學生角色。管理員先設定老師角色的工作流程權限（不會自動授予 tpl_activity）：

```http
PUT {{baseUrl}}/activity/roles/teacher/permissions
```

```json
{ "permissions": ["manage", "grade", "submit"] }
```

manage 可建立名單及刪除未提交草稿；grade 可評分及退回成果；submit 可提交分數。admin／super_admin 自動具有這三項權限，但也不能代填或代提交學生的成果。

```http
GET {{baseUrl}}/activities/by-code/{{activityCode}}/participants?limit=50&offset=0
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants
```

POST 的 raw JSON（將 s001 換成現存本校帳戶）：

```json
{ "userCode": "s001" }
```

成功回傳 201，將 data.id 存為 `participantId`；重複加入為 409，活動或本校帳戶不存在為 404。

```http
PATCH {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}
```

先切換為 s001 學生登入，PATCH 儲存成果草稿：

```json
{ "impression": "活動後的感想", "media": "/uploads/photo.jpg" }
```

兩個欄位均為最多 10000 字元的字串，會去除首尾空白；省略保留，空字串清空。media 仍是連結／路徑文字，未提供檔案上傳。只有該學生本人可以填寫，老師、管理員及其他帳戶不能代填。

學生本人完成後提交（無 Body）：

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/submit-content
```

感想／media 至少一項非空才可提交。提交後鎖定內容。切換為有 grade 權限老師，再 PATCH 同一筆紀錄儲存分數：

```json
{ "score": 80 }
```

score 必須是 JSON 安全整數；老師不可評自己的紀錄。儲存後 status=1。不能直接提交 status，亦不能同時修改內容和分數。

管理員可在評分提交前指定審批老師；只有被指定的人可以審批，老師角色本身不代表可批准全部紀錄：

```http
PUT {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/approvers
```

```json
{ "userCodes": ["teacher02", "teacher03"] }
```

有 submit 權限老師提交評分（無 Body）：

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/submit-grade
```

有指定審批人時 status=2；管理員未指定審批人時直接 status=3。提交者不可同時為審批人，提交後分數及審批名單鎖定。

切換成每位指定審批老師，各自提交批准（無 Body 或可選 comment）：

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/approve
```

全部批准才成為 status=3。駁回使用 `/reject`，Body 為 `{"comment":"請重核分數"}`，原因必填；紀錄回到 status=1。重新提交會建立全新審批輪次，不沿用上輪批准。

需要學生修改成果時，有 grade 權限老師呼叫 `/return-content`，Body 為 `{"comment":"請補充內容"}`。只可在 status=0/1 退回；status=2 須先駁回，或由原提交者呼叫 `/withdraw-grade` 撤回。退回成果後學生重新提交，老師須重新儲存分數。已發布紀錄目前不可重開。

GET 單筆路徑可查看審批歷史。展示清單使用 `GET .../participants?published=true`，只顯示 status=3，但仍需登入及 tpl_activity。一般帳戶只能讀自己／指定審批的紀錄及已發布紀錄；管理員或有工作流程權限角色可查看本校全部。

```http
DELETE {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}
```

DELETE 須 manage 權限，只可刪除 status=0 且 submissionStatus=draft 的名單，否則 409。不需 Body，成功為 200，重複刪除為 404。測試時確認學生不能改分數、老師不能自行移除審批人、提交後鎖定、跨校操作為 404、撤銷學校開通後管理員亦為 403。完整規則見 [活動參與名單 API](api_list.md#活動參與名單tpl_activity)。

後端啟動會自動升級舊資料，保留活動代碼、參與者及內容。首次加入工作流程時，舊 status 存入 legacy_status，紀錄回到 status=0、submissionStatus=draft，須重新提交及評分；後續啟動不重設已升級紀錄。

建議測試：未登入 GET 得到 401 → 本校未開通或老師角色未授權時 GET 得到 403 → 開通及分配角色後 GET 得到 200 → 老師 POST／PATCH／DELETE 得到 403 → 其他學校管理員查此 ID 得到 404 → 撤銷角色或學校授權後原登入立即失去存取權。撤銷授權不刪除活動資料，重新開通後仍可查看；一般老師需重新分配角色授權。DELETE 活動本身則會永久刪除紀錄。

活動列表可用 API 目錄 `GET /api/endpoints` 查到，但實際查詢仍須通過 tpl_activity 權限檢查。此版本沒有活動前端畫面。

## 可直接使用的測試 JSON

在 Postman 選擇 Body → raw → JSON，貼上以下內容。這些是 JSON 物件，無需再用雙引號包住整段。`baseUrl` 設為 `http://localhost:3000/api`；先建立活動並保存回應中的 `activityId`、`activityCode`，再建立參與名單並保存 `participantId`。帳戶代碼請換成已存在的同校測試帳戶。

### 新增活動（管理員）

`POST {{baseUrl}}/import/activities`

```json
{
  "titleEn": "Reading Day API Test",
  "titleZh": "閱讀日 API 測試",
  "descriptionEn": "Students share their favourite books.",
  "descriptionZh": "學生分享喜愛的書籍。",
  "academicYear": "2026/27",
  "period": "1",
  "sourceType": "manual",
  "details": {
    "venue": "School Library",
    "date": "2026-11-20",
    "startTime": "09:00",
    "endTime": "11:00"
  }
}
```

最簡單的新增測試只需：

```json
{
  "titleEn": "Minimal Activity Test"
}
```

兩個範例各自發送都會建立一筆活動。`details` 是補充資料，範例中的日期及時間不代表系統會自動排程或驗證其業務格式。

### 修改活動（管理員）

`PATCH {{baseUrl}}/activities/{{activityId}}`

```json
{
  "titleEn": "Reading Week API Test",
  "titleZh": "閱讀週 API 測試",
  "details": {
    "venue": "School Hall",
    "date": "2026-11-21"
  }
}
```

未提交的業務欄位保留；`details` 完整替換，因此原有 startTime、endTime 會移除。

### 設定老師工作流程權限（管理員）

`PUT {{baseUrl}}/activity/roles/teacher/permissions`

```json
{
  "permissions": ["manage", "grade", "submit"]
}
```

此設定不會授予 Template 使用權；本校及相關角色仍須先開通／獲授權使用 `tpl_activity`。

### 新增參與學生（管理員或有 manage 權限的老師）

`POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants`

```json
{
  "userCode": "s001"
}
```

此端點每次只接受一個物件，不接受學生陣列。

### 儲存學生成果（s001 本人）

`PATCH {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}`

```json
{
  "impression": "我閱讀了一本有關海洋的書，學會了保護海洋的重要性。",
  "media": "/uploads/reading-day-test.jpg"
}
```

`media` 是字串，不會上傳或建立檔案；請使用實際存在的測試連結或路徑。儲存後由學生本人呼叫 `POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/submit-content`，Body 選 **none**。

### 儲存分數（有 grade 權限的老師）

沿用上述參與紀錄的 PATCH 路徑，成果須已提交：

```json
{
  "score": 85
}
```

分數須為 JSON 安全整數；目前 API 沒有設定 0–100 的範圍限制。不要在同一請求混合 score 和 impression／media。

### 指定審批人（管理員）

`PUT {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/approvers`

```json
{
  "userCodes": ["teacher02", "teacher03"]
}
```

兩名審批人須為啟用中的同校帳戶，具 Template 使用權，不能是參與學生；提交分數的老師不能同時列為審批人。評分提交前可使用 `{"userCodes":[]}` 清空審批人，之後提交分數會直接發布。

有 submit 權限的老師呼叫 `POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/submit-grade`，Body 選 **none**，再切換成指定審批人操作。

### 批准、駁回及退回成果

指定審批人批准：`POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/approve`。可選擇無 Body，或使用：

```json
{
  "comment": "已核對成果及分數，同意發布。"
}
```

指定審批人駁回：`POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/reject`。comment 必填：

```json
{
  "comment": "請重新核對評分準則及分數。"
}
```

有 grade 權限的老師退回成果：`POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/return-content`。只可在已提交成果且 status=0/1 時使用，comment 必填：

```json
{
  "comment": "請補充閱讀感想，再重新提交。"
}
```

GET、DELETE、submit-content、submit-grade 及 withdraw-grade 請求均不需要 JSON Body。請勿提交 `schoolCode`、`author`、`updatedBy`、時間或 `status` 來指定身份或跳過工作流程；這些值由後端處理。

## Postman API 測試案例

以下為手動驗收案例，預期結果依目前後端路由整理；新增本節不代表已實際執行 API。請使用測試學校與測試帳戶，依各階段順序操作。錯誤案例不應改變原有資料，失敗後可用 GET 核對。

### 測試準備及登入

啟動後端：在專案根目錄執行 `npm run dev:backend`。依 [帳戶教學](create_account.md) 準備以下身份；密碼使用各自的測試密碼，不使用真實帳戶。

| 身份 | 範例 userCode／roleCode | 準備條件 |
| --- | --- | --- |
| A 校管理員 | `administrator`／`admin` | A 校已開通 `tpl_activity` |
| 評分老師 | `teacher01`／`teacher` | 具 Template 及 manage、grade、submit 權限 |
| 審批老師 | `teacher02`、`teacher03`／`reviewer` | 具 Template 使用權；不需要額外工作流程權限 |
| 學生 | `s001`、`s002`／`student` | 具 Template 使用權，沒有工作流程權限 |
| 未授權老師 | `teacher04`／`no_activity` | 沒有 Template 使用權 |
| B 校管理員 | B 校管理員帳戶／`admin` | B 校已開通 Template，用於跨校測試 |
| Developer | 已建立的 Developer 帳戶 | 啟用狀態，用於平台唯讀及開通測試 |

先由 Developer 建立／確認 Template，並向 A、B 兩校開通；再由 A 校管理員授權 `teacher`、`reviewer`、`student` 角色。操作見 [Template 指南](new_template_guide.md#5-template-目錄及學校角色授權)。不要向 `no_activity` 角色授權。

Postman Collection 設定 Authorization 為 **No Auth**，啟用 Cookie jar；全部使用 `localhost`。切換身份時重新登入，新的登入 Cookie 會取代原身份。未登入測試應移除 Cookie 及 Authorization header，或在該請求停用 Cookie jar。

Collection 變數：

| 變數 | 值／來源 |
| --- | --- |
| `baseUrl` | `http://localhost:3000/api` |
| `schoolCode` | A 校實際代碼 |
| `otherSchoolCode` | B 校實際代碼 |
| `activityId`、`activityCode` | C01 建立活動後保存 |
| `participantId` | P03 建立 s001 名單後保存 |
| `cleanupParticipantId` | 清理案例建立的 s002 名單 ID |

學校身份登入使用 `POST {{baseUrl}}/login`，Body 選 raw → JSON：

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "teacher01",
  "password": "YOUR_TEST_PASSWORD"
}
```

預期 200；可呼叫 `GET {{baseUrl}}/auth/me` 核對目前身份。B 校登入改用 `{{otherSchoolCode}}`。Developer 改用 `POST {{baseUrl}}/developer/login`，Body 只有 `userCode`、`password`。

下列表格路徑均加在 `{{baseUrl}}` 後面。`—` 表示不需 Body；有 Body 時使用 raw JSON。

### A. 活動 CRUD 與輸入驗證

以 A 校管理員執行 C01：`POST {{baseUrl}}/import/activities`。

```json
{
  "titleEn": "Activity API Test",
  "titleZh": "活動 API 測試",
  "descriptionEn": "Postman acceptance test",
  "academicYear": "2026/27",
  "period": "1",
  "sourceType": "manual",
  "details": { "venue": "Hall", "round": 1 }
}
```

在 C01 的 Scripts → Post-response 保存識別值：

```javascript
pm.test('C01: activity created', function () {
  pm.response.to.have.status(201);
  const body = pm.response.json();
  pm.expect(body.success).to.eql(true);
  pm.expect(body.data.id).to.be.a('number');
  pm.expect(body.data.activityCode).to.be.a('string').and.not.empty;
  pm.expect(body.data.schoolCode).to.eql(pm.collectionVariables.get('schoolCode'));
  pm.collectionVariables.set('activityId', body.data.id);
  pm.collectionVariables.set('activityCode', body.data.activityCode);
});
```

| 案例 | 身份 | Method／路徑 | Body | 預期結果 |
| --- | --- | --- | --- | --- |
| C01 | 管理員 | POST `/import/activities` | 上方 JSON | 201；保存兩個識別值，作者為管理員 |
| C02 | 管理員 | GET `/activities?limit=50&offset=0` | — | 200；包含新活動，回傳 total、limit、offset |
| C03 | teacher01 | GET `/activities/{{activityId}}` | — | 200；details 為物件 |
| C04 | 管理員 | PATCH `/activities/{{activityId}}` | `{"titleEn":"Updated API Test","details":{"venue":"Library"}}` | 200；activityCode、author、createdAt 保留，details 不再含 round |
| C05 | 管理員 | GET `/activities/{{activityId}}` | — | 200；核對 C04 已保存及 updatedBy 為目前帳戶 |
| C06 | 管理員 | POST `/import/activities` | `{"titleEn":""}` | 400；不新增活動 |
| C07 | 管理員 | PATCH `/activities/{{activityId}}` | `{"details":[]}` | 400；原 details 保留 |
| C08 | 管理員 | PATCH `/activities/{{activityId}}` | `{}` | 400；沒有可更新欄位 |
| C09 | 管理員 | GET `/activities?limit=201` | — | 400；limit 上限 200 |
| C10 | 管理員 | GET `/activities/not-a-number` | — | 400；活動 ID 必須為正整數 |
| C11 | teacher01 | POST `/import/activities` | C01 JSON | 403；工作流程 manage 權限不等於建立活動權限 |
| C12 | teacher01 | PATCH `/activities/{{activityId}}` | `{"titleEn":"Blocked"}` | 403 |
| C13 | teacher01 | DELETE `/activities/{{activityId}}` | — | 403 |

此階段不要以管理員刪除 C01 活動，後續名單案例會沿用它。`update_at` 使用資料庫時間；快速連續操作可能落在同一秒，不應要求時間字串每次必定不同。

### B. 工作流程權限與參與名單

本節使用 `{{baseUrl}}/activities/by-code/{{activityCode}}/participants` 作為名單集合路徑。為縮短表格，`P` 表示此路徑，`M` 表示 `P/{{participantId}}`；**P、M 是閱讀用縮寫，不是 Postman 變數**。發送時請展開完整路徑。

| 案例 | 身份 | Method／路徑 | Body | 預期結果 |
| --- | --- | --- | --- | --- |
| P01 | 管理員 | PUT `/activity/roles/teacher/permissions` | `{"permissions":["manage","grade","submit"]}` | 200 |
| P02 | 管理員 | GET `/activity/roles/teacher/permissions` | — | 200；包含上述三項權限 |
| P03 | teacher01 | POST P | `{"userCode":"s001"}` | 201；status=0、submissionStatus=draft；保存 data.id 為 participantId |
| P04 | teacher01 | POST P | `{"userCode":"s001"}` | 409；同一學生不可重複加入同一活動 |
| P05 | teacher01 | POST P | `{"userCode":"missing_test_user"}` | 404；請確保此代碼在 A 校不存在 |
| P06 | s002 | GET P | — | 200；data 不包含 s001 的未發布紀錄 |
| P07 | s002 | GET M | — | 403；不能直接查看其他學生的未發布紀錄 |
| P08 | s001 | GET M | — | 200；本人可查看草稿 |
| P09 | s001 | POST P | `{"userCode":"s002"}` | 403；沒有 manage 權限 |
| P10 | teacher01 | PUT `/activity/roles/teacher/permissions` | `{"permissions":[]}` | 403；老師不可自行變更角色權限 |
| P11 | 管理員 | PUT `/activity/roles/teacher/permissions` | `{"permissions":["approve"]}` | 400；不接受未知權限 |

P03 的 Post-response script：

```javascript
pm.test('P03: participant created', function () {
  pm.response.to.have.status(201);
  const data = pm.response.json().data;
  pm.expect(data.userCode).to.eql('s001');
  pm.expect(data.status).to.eql(0);
  pm.expect(data.submissionStatus).to.eql('draft');
  pm.collectionVariables.set('participantId', data.id);
});
```

### C. 成果提交、評分與審批

沿用上節 P、M 路徑縮寫，按順序測試；成功狀態變更均回傳 200。

| 案例 | 身份 | Method／路徑 | Body | 預期結果 |
| --- | --- | --- | --- | --- |
| W01 | s001 | POST M`/submit-content` | — | 400；空白成果不可提交 |
| W02 | teacher01 | PATCH M | `{"score":80}` | 409；成果未提交不可評分 |
| W03 | teacher01 | PATCH M | `{"impression":"代填"}` | 403；老師不可代填成果 |
| W04 | s001 | PATCH M | `{"impression":"活動測試感想","media":"/uploads/test.jpg"}` | 200；仍為 draft、status=0 |
| W05 | s001 | PATCH M | `{"score":100}` | 403；學生不可評自己的分數 |
| W06 | s001 | PATCH M | `{"impression":"test","score":80}` | 400；內容和分數不可同時修改 |
| W07 | s001 | POST M`/submit-content` | — | 200；submissionStatus=submitted |
| W08 | s001 | PATCH M | `{"impression":"修改已提交內容"}` | 409；內容鎖定 |
| W09 | teacher01 | PATCH M | `{"score":80.5}` | 400；分數須為安全整數 |
| W10 | teacher01 | PATCH M | `{"score":80}` | 200；status=1 |
| W11 | teacher01 | PUT M`/approvers` | `{"userCodes":[]}` | 403；只有管理員可指定審批人 |
| W12 | 管理員 | PUT M`/approvers` | `{"userCodes":["teacher02","teacher03"]}` | 200；approvers 包含兩人 |
| W13 | teacher01 | POST M`/submit-grade` | — | 200；status=2，approvalRound=1 |
| W14 | teacher01 | PATCH M | `{"score":90}` | 409；待審期間分數鎖定 |
| W15 | 管理員 | PUT M`/approvers` | `{"userCodes":[]}` | 409；待審期間名單鎖定 |
| W16 | teacher01 | POST M`/approve` | — | 403；提交者不可自批 |
| W17 | teacher02 | POST M`/approve` | — | 200；仍為 status=2，等待另一位審批人 |
| W18 | teacher02 | POST M`/approve` | — | 409；同一輪不可重複審批 |
| W19 | teacher03 | POST M`/approve` | `{"comment":"確認發布"}` | 200；status=3 |
| W20 | s002 | GET P`?published=true` | — | 200；包含已發布的 s001 紀錄，所有列 status=3 |
| W21 | s001 | GET M | — | 200；approvals 有兩筆本輪 approved，events 包含 publish |
| W22 | teacher01 | POST M`/return-content` | `{"comment":"重開"}` | 409；已發布不可重開 |
| W23 | teacher01 | DELETE M | — | 409；已發布紀錄不可刪除 |
| W24 | 管理員 | DELETE `/activities/{{activityId}}` | — | 409；活動仍有參與紀錄 |

針對 W13、W19 等狀態案例，可在各請求加入下列 script，將 `expectedStatus` 換成表中的 status：

```javascript
const expectedStatus = 2; // W13 = 2；W19 = 3
pm.test('Workflow state matches expectation', function () {
  pm.response.to.have.status(200);
  const body = pm.response.json();
  pm.expect(body.success).to.eql(true);
  pm.expect(body.data.status).to.eql(expectedStatus);
});
```

### D. 駁回、撤回、退回成果與直接發布

另由 teacher01 在同一活動為 s002 建立名單，保存其 ID 為 `retryParticipantId`。本節 `R` 表示 `{{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{retryParticipantId}}`。使用獨立紀錄，避免依賴已發布的 s001 紀錄。

| 次序 | 身份 | 操作 | 預期結果 |
| --- | --- | --- | --- |
| D01 | s002 | PATCH R `{"impression":"重試流程"}`，再 POST R`/submit-content` | 各 200；成果 submitted |
| D02 | teacher01 | PATCH R `{"score":70}` | 200；status=1 |
| D03 | 管理員 | PUT R`/approvers` `{"userCodes":["teacher02"]}` | 200 |
| D04 | teacher01 | POST R`/submit-grade`，無 Body | 200；status=2、approvalRound=1 |
| D05 | teacher02 | POST R`/reject` `{"comment":""}` | 400；仍為待審 |
| D06 | teacher02 | POST R`/reject` `{"comment":"請重核分數"}` | 200；status=1，保留第一輪 rejected |
| D07 | teacher01 | POST R`/submit-grade`，無 Body | 200；status=2、approvalRound=2，新一輪 pending |
| D08 | 管理員 | POST R`/withdraw-grade`，無 Body | 403；不是原提交者，即使是管理員也不能撤回 |
| D09 | teacher01 | POST R`/withdraw-grade`，無 Body | 200；status=1 |
| D10 | teacher01 | POST R`/return-content` `{"comment":"請補充感想"}` | 200；status=0、submissionStatus=draft |
| D11 | s002 | PATCH R `{"impression":"已補充"}`，再 POST R`/submit-content` | 各 200；重新提交成果 |
| D12 | teacher01 | POST R`/submit-grade`，無 Body | 409；退回後須重新儲存分數 |
| D13 | teacher01 | PATCH R `{"score":85}` | 200；status=1 |
| D14 | 管理員 | PUT R`/approvers` `{"userCodes":[]}` | 200；清空審批人 |
| D15 | teacher01 | POST R`/submit-grade`，無 Body | 200；直接 status=3，approvalRound=3 |

GET R 核對歷史保留前兩輪的 rejected／pending 紀錄；新輪次不會沿用舊批准。沒有審批人時直接發布，不會產生新一輪的個別審批列。

### E. 登入、學校隔離及即時撤權

完成正常流程後再進行撤權，避免干擾前面案例。B 校須已開通 Template，否則會先得到 403，無法驗證跨校 404。

| 案例 | 身份／條件 | 請求 | 預期結果 |
| --- | --- | --- | --- |
| S01 | 未登入 | GET `/activities` | 401 |
| S02 | teacher04，未獲角色授權 | GET `/activities` | 403 |
| S03 | B 校管理員 | GET `/activities/{{activityId}}` | 404 |
| S04 | B 校管理員 | PATCH `/activities/{{activityId}}`，Body `{"titleEn":"Other school"}` | 404；A 校資料保持不變 |
| S05 | B 校管理員 | GET `/activities/by-code/{{activityCode}}/participants/{{participantId}}` | 404 |
| S06 | A 校 teacher01 | GET `/activities?schoolCode={{otherSchoolCode}}` | 200；仍只回傳 A 校資料 |
| S07 | Developer | GET `/developer/activities?schoolCode={{schoolCode}}` 及 `/developer/activities/{{activityId}}` | 各 200；可跨校唯讀查詢 |
| S08 | A 校管理員 | DELETE `/roles/by-code/teacher/templates/tpl_activity` | 200；移除 teacher 的手動授權 |
| S09 | teacher01 | GET `/activities` | 403；即使工作流程權限仍在也不能存取 |
| S10 | A 校管理員 | PUT `/roles/by-code/teacher/templates/tpl_activity` | 200；無 Body，恢復授權 |
| S11 | teacher01 | GET `/activities/{{activityId}}` | 200；資料仍在 |
| S12 | Developer | DELETE `/developer/schools/{{schoolCode}}/templates/tpl_activity` | 200；撤銷 A 校開通 |
| S13 | A 校管理員 | GET `/activities` | 403；管理員亦不能繞過學校開通 |
| S14 | Developer | PUT `/developer/schools/{{schoolCode}}/templates/tpl_activity` | 200；無 Body，重新開通 |
| S15 | A 校管理員 | GET `/activities/{{activityId}}` | 200；活動未因撤權刪除 |

每次登入後仍可繼續做其他獨立請求；「即時」表示下一次請求即重新檢查授權，不依賴登出／重新登入刷新權限。學校撤權會移除角色授權，S14 後請由管理員重新授權 teacher、reviewer、student，並用 GET `/school/templates` 確認；管理員自動權限會隨重新開通恢復。

### F. 刪除與測試資料整理

已發布紀錄目前不可刪除或重開，因此 C01 的活動及已發布名單會保留在測試學校。不要為清理資料而直接修改正式資料庫。以下使用另一個活動驗證可刪除路徑：

1. 管理員 POST `/import/activities`，Body `{"titleEn":"Cleanup API Test"}`；預期 201，另存 `cleanupActivityId`、`cleanupActivityCode`，不要覆蓋前面變數。
2. teacher01 POST `/activities/by-code/{{cleanupActivityCode}}/participants`，Body `{"userCode":"s002"}`；預期 201，保存 `cleanupParticipantId`，保持未提交草稿。
3. 管理員 DELETE `/activities/{{cleanupActivityId}}`；預期 409。
4. teacher01 DELETE `/activities/by-code/{{cleanupActivityCode}}/participants/{{cleanupParticipantId}}`；預期 200；重複相同請求為 404。
5. 管理員 DELETE `/activities/{{cleanupActivityId}}`；預期 200；再 GET 或 DELETE 相同活動 ID 均為 404。

記錄實際結果、使用身份及失敗回應；若需程式化回歸測試，可在專案根目錄執行既有後端測試 `npm test`。本節是 Postman 手動驗收說明，不會自動建立帳戶、開通 Template 或發送請求。

## 相關文件

- [資料表定義](../backend/db/schema.js)
- [資料庫關係圖](../backend/db/schema.mmd)
- [Postman 參與名單操作](#在-postman-管理參與名單)
- [活動參與名單 API](api_list.md#活動參與名單tpl_activity)
