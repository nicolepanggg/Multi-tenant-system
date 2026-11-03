# 使用 Postman 匯入用戶資料

`POST /api/import/users` 支援單一 JSON 用戶、JSON 批次陣列，以及 Excel／JSON 檔案上傳。

## 1. 先登入學校管理員

在 Postman 建立請求：

```http
POST http://localhost:3000/api/login
```

Authorization 選 **No Auth**，Body 選 **raw → JSON**：

```json
{
  "schoolCode": "octopus-school",
  "userCode": "administrator",
  "password": "你的管理員密碼"
}
```

按 **Send**，確認回傳 HTTP 200。Postman 會保存登入 Cookie；後續請求使用相同主機名稱 `localhost`，並保持 Cookie jar 啟用。

匯入前可用以下請求查詢該校已有的角色：

```http
GET http://localhost:3000/api/roles
```

Authorization 選 **No Auth**。以下範例假設該校已有 `teacher` 角色；若沒有，請先建立角色，或改用查詢結果中的 `roleCode`。

## 2. 使用 Excel 上傳

### 準備 Excel

第一個工作表的第一行填入欄位名稱，大小寫須相同：

| userCode | chiName | engName | role | password | isActive |
| --- | --- | --- | --- | --- | --- |
| t001 | 陳老師 | Chan | teacher | Teacher123! | TRUE |
| t002 | 李老師 | Lee | teacher | Teacher123! | TRUE |

- 必填：`userCode`、`chiName`、`role`、`password`。`userCode` 亦可使用別名 `userId`。
- 選填：`engName`、`isActive`。
- 帳號及密碼儲存格請設為「文字」，保留前導零。
- `isActive` 接受 TRUE/FALSE 或 1/0，留空預設 true。
- 只讀第一個工作表，空白行略過，不接受額外或重複欄位名稱。
- 儲存為 **`.xlsx`**；不支援舊版 `.xls`。

### 在 Postman 上傳

建立請求：

```http
POST http://localhost:3000/api/import/users
```

1. Authorization 選 **No Auth**。
2. Body 選 **form-data**。
3. 新增 Key：`file`。
4. 將 Key 旁的類型由 **Text** 改為 **File**。
5. 點 **Select Files**，選取 Excel 檔案。
6. 不要加入其他表單欄位；移除手動設定的 `Content-Type`，讓 Postman 自動產生 multipart boundary。
7. 按 **Send**。

## 3. 直接輸入 JSON 批次資料

使用相同請求：

```http
POST http://localhost:3000/api/import/users
```

Authorization 選 **No Auth**，Body 選 **raw → JSON**，輸入用戶陣列：

```json
[
  {
    "userCode": "t001",
    "chiName": "陳老師",
    "engName": "Chan",
    "role": "teacher",
    "password": "Teacher123!",
    "isActive": true
  },
  {
    "userCode": "t002",
    "chiName": "李老師",
    "engName": "Lee",
    "role": "teacher",
    "password": "Teacher123!",
    "isActive": true
  }
]
```

按 **Send**。JSON 的 `isActive` 必須使用布林值 `true`／`false`，不要加引號，也不要使用 1/0。

只匯入一個用戶時，也可直接傳入單一物件，不加外層 `[]`；成功回應沿用 `success`／`data` 格式。

## 4. 上傳 JSON 檔案

將上述用戶陣列儲存為 UTF-8 編碼的 `users.json`，內容必須為陣列。

在 Postman 使用 `POST http://localhost:3000/api/import/users`，Authorization 選 **No Auth**，Body 選 **form-data**。新增 `file` 欄位、類型選 **File**，選取 `users.json` 後按 **Send**。不要手動設定 `Content-Type`，也不要加入其他表單欄位。

## 5. 檢查批次回應

全部成功的例子：

```json
{
  "success": true,
  "total": 2,
  "created": 2,
  "updated": 0,
  "failed": 0,
  "requestId": "..."
}
```

部分失敗的例子（JSON 陣列第 2 筆的角色不存在）：

```json
{
  "success": false,
  "total": 2,
  "created": 1,
  "updated": 0,
  "failed": 1,
  "report": [
    {
      "row": 2,
      "userCode": "t002",
      "success": false,
      "reason": "role does not exist"
    }
  ],
  "requestId": "..."
}
```

`created` 為新增成功筆數，`updated` 為更新成功筆數，`failed` 為失敗筆數。`report` 只列失敗資料，全數成功時省略。

JSON 的 `row` 從 1 開始；Excel 使用實際工作表行號，第一筆資料通常是第 2 行。每筆獨立儲存，失敗不影響其他列；修正後可只重傳失敗資料。即使全部資料失敗，批次處理完成仍回傳 HTTP 200，請檢查 `success`、`failed` 及 `report`。

## 6. 限制與更新行為

- 每批 **1–200 筆**；每次只上傳一個檔案，檔案上限 **2 MiB**。
- 直接輸入的 JSON request body 另受 **1 MiB** 上限限制。
- 同校相同 `userCode` 會更新既有資料及密碼，並使該用戶原有登入失效。
- 每筆必須提供密碼；省略 `engName` 會設為 null，省略 `isActive` 會設為 true。
- 同批重複 `userCode` 的後續列會失敗。
- 用戶只會匯入登入者所屬學校，`role` 必須已存在於該校。
- 學校管理員不能透過此 API 建立或修改受保護管理員帳戶。
- 未登入回傳 401，權限不足回傳 403。空批次、超過筆數、無效檔案或超過檔案大小限制回傳 400。

相關文件：[帳戶與 Postman 教學](create_account.md)、[API 清單](api_list.md)。
