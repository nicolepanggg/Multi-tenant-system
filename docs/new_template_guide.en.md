# AI Implementation Guide: New Templates and Business Tables

[中文版](new_template_guide.md)

Use this guide when adding a Template feature to this project. Refer to the existing tpl_activity, activity table, and activity.routes.js. Read the actual implementation before editing so the new feature follows the current code.

## 1. Purpose and scope

A new Template feature includes a Template catalog entry, a dedicated business table, protected APIs, endpoint catalog entries, documentation, and tests.

Every new Template business table must include school_code, user_code, author, updated_by, create_at, and update_at, in addition to id and its business fields. Do not remove user_code or author because their initial values are identical. This requirement does not mean rebuilding existing system tables or adding these fields to junction tables such as school_templates and role_templates.

A Template identifies a feature and its access permissions. It is not a table name that clients can choose dynamically. The backend explicitly maps each feature to its Template and business table:

```text
tpl_report
    ↓ requireTemplateAccess(db, 'tpl_report')
/api/reports
    ↓ school_code filtering and parameterized SQL
report table
```

## 2. Confirm the feature before implementation

Determine the Template code (for example, tpl_report), display name, business table name (report), plural API resource name (reports), business fields, and read/write permissions. Unless otherwise specified, follow the activity rules:

- Ordinary users need a role grant to read all records in their school, not only records they created.
- admin and super_admin automatically receive access to Templates enabled for their school.
- Creating, updating, and deleting records require a same-school admin or super_admin, and the school must have the Template enabled.
- Active Developer accounts can read across schools, including schools that are disabled or do not have the Template enabled.
- Do not provide Developer write operations unless the user explicitly requests them.

## 3. Required fields and their meaning

| Database field | API field | Source and rules |
| --- | --- | --- |
| id | id | Automatically generated INTEGER primary key |
| school_code | schoolCode | request.user.schoolCode; ordinary PATCH requests cannot change it |
| user_code | userCode | Original creating user; set from the signed-in account on creation and preserve on updates |
| author | author | Original author; set from request.user.userCode on creation and preserve on updates |
| updated_by | updatedBy | Latest editor; set from request.user.userCode on creation and every successful update |
| create_at | createdAt | Database creation timestamp; preserve after creation |
| update_at | updatedAt | Defaults to the current timestamp on creation; explicitly update in SQL on each successful edit |

Under the current rules, user_code and author have the same value. Keep both fields. If user_code later needs to identify the person a record belongs to, define assignment permissions and same-school validation separately rather than silently changing its meaning.

Identity and timestamp fields are controlled by the backend or database. Never trust schoolCode, school_code, userCode, user_code, author, updatedBy, updated_by, or timestamps supplied in the request body. PATCH must use an explicit allowlist of editable business fields.

## 4. Example table

Add the table to sqliteTables and the index to sqliteIndexes in backend/db/schema.js. Replace report and its business fields with the new feature's fixed names:

```sql
CREATE TABLE IF NOT EXISTS report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_code TEXT NOT NULL REFERENCES schools(school_code),
  user_code TEXT NOT NULL,
  author TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '{}',
  create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_code, user_code) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, author) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, updated_by) REFERENCES users(school_code, user_code)
);

CREATE INDEX IF NOT EXISTS idx_report_school_id ON report(school_code, id);
```

Account codes are unique within a school, so all three account foreign keys must include school_code. Do not reference accounts by user_code alone. By default, do not cascade account deletion to business records. Disabling an account must not erase historical data.

Use dedicated columns for important fields that need filtering, sorting, or aggregation. Reserve details for supplementary JSON objects. Validate it, store it with JSON.stringify, and return it using JSON.parse. Updates replace the entire details object by default; document this explicitly rather than implying an automatic merge.

CREATE TABLE IF NOT EXISTS creates missing tables but does not upgrade an existing table. If an older table already exists, inspect it and propose a data-preserving upgrade. Do not delete the database or assume restarting will change existing columns.

## 5. Template catalog, school entitlements, and role grants

Creating a business table does not enable the feature for every school. Sign in as Developer and create the Template through the existing API:

```http
POST /api/developer/import/templates
```

```json
{
  "templateCode": "tpl_report",
  "templateName": "Report"
}
```

Enable it for a specific school, with no body:

```http
PUT /api/developer/schools/octopus-school/templates/tpl_report
```

Then sign in as an administrator of that school and grant access to an ordinary role, with no body:

```http
PUT /api/roles/by-code/teacher/templates/tpl_report
```

The database permission chain is templates → school_templates → role_templates. Composite foreign keys ensure the role and school entitlement belong to the same school. Business tables do not need a fixed template_code column. Do not add a cascading foreign key from business records to school_templates: revoking access must preserve the records.

Do not let client-supplied templateCode values bypass authorization. Never construct arbitrary SQL table names from templateCode.

## 6. Routes and shared authorization

Create backend/routes/report.routes.js using the registration pattern in activity.routes.js and the shared middleware:

```js
import { requireTemplateAccess } from '../middlewares/template-access.js'

export const registerReportRoutes = (app, { db, auth }) => {
  const access = requireTemplateAccess(db, 'tpl_report')

  app.get('/api/reports', auth.requireAuth, access, listReports)
  app.get('/api/reports/:id', auth.requireAuth, access, getReport)
  app.post('/api/import/reports', auth.requireAuth, auth.requireAdmin, access, createReport)
  app.patch('/api/reports/:id', auth.requireAuth, auth.requireAdmin, access, updateReport)
  app.delete('/api/reports/:id', auth.requireAuth, auth.requireAdmin, access, deleteReport)

  app.get('/api/developer/reports', auth.requireAuth, auth.requireDeveloper, listAllReports)
  app.get('/api/developer/reports/:id', auth.requireAuth, auth.requireDeveloper, getAnyReport)
}
```

This is a routing skeleton, not a complete executable module. Implement the referenced handlers. Import and register the module in app.js. Register modules containing /api/developer routes before registerDeveloperRoutes so its generic school router does not interpret those paths.

Business-data POST routes must use the /api/import/ prefix. If creation supports only a single object, explicitly reject arrays and do not describe it as a batch import. If batches are required, implement and test independent transactions and per-row reports.

For a working batch example, see `/api/import/users` in `backend/routes/import.routes.js` and its file parser in `backend/utils/user-import.js`. It accepts JSON arrays or a multipart `file` containing `.xlsx` or a `.json` array, with 1–200 rows and a 2 MiB file limit. Each row has its own transaction; HTTP 200 batch results include created/updated/failed counts and failed-row reports, with actual worksheet row numbers for Excel. Preserve the existing single-object response when extending an API. File support is specific to user import; do not assume other import routes accept Excel. Document and test supported file types, headers, limits, duplicate handling, school isolation, and permissions. See [API usage](../api_list.md) and [Postman instructions](../create_account.md).

## 7. School isolation and automatic attribution

Every school-facing SELECT, UPDATE, and DELETE must filter by the authenticated schoolCode, even after the Template middleware succeeds:

```sql
SELECT * FROM report WHERE id = ? AND school_code = ?;

UPDATE report
SET title = ?, updated_by = ?, update_at = CURRENT_TIMESTAMP
WHERE id = ? AND school_code = ?;

DELETE FROM report WHERE id = ? AND school_code = ?;
```

```js
const schoolCode = request.user.schoolCode
const userCode = request.user.userCode
// INSERT: use schoolCode and set user_code, author, updated_by to userCode.
// UPDATE: set updated_by to userCode; preserve user_code, author, create_at.
```

Return 404 when the ID does not exist in the current school, including when it belongs to another school. Do not fetch a foreign school's record without a school filter and then expose its contents or school name.

Developer queries may omit the school filter only after active Developer authentication. Support a schoolCode filter on lists. Developer writes cannot reuse school INSERT logic directly: Developer accounts are not stored in users, so author foreign keys and delegated attribution require a separate design.

## 8. Validation and response conventions

- Return 401 for missing or expired authentication; return 403 for missing Template access or insufficient write permissions.
- Return 400 for invalid IDs, strings, JSON, or other input; return 404 for records outside the accessible scope.
- Return 201 for single-record creation and 200 for successful reads, updates, and deletes.
- Lists support limit (default 50, maximum 200), offset (default 0), and deterministic ordering. Return data, total, limit, and offset.
- PATCH preserves omitted business fields. Return 400 if no editable fields are supplied.
- Validate lengths, details types, and business rules before writing. Do not expose password hashes, SQL, or other schools' data.
- Use the existing db.transaction for multi-step writes. Do not manually issue BEGIN/COMMIT or bypass the SQLite operation queue.

## 9. Endpoint catalog and documentation

Update backend/routes/endpoints.routes.js with school read/write endpoints and Developer read endpoints. Do not advertise a route without registering it in app.js. Shared Developer school routes do not automatically include the new feature unless its router is actually registered there.

At minimum, update:

| File | Required updates |
| --- | --- |
| api_list.md | All new APIs, permissions, bodies, pagination, and statuses |
| create_account.md | School CRUD and authorization test instructions |
| developer_control.md | Template creation, school enablement, and cross-school read examples |
| backend/db/schema.mmd | New table, standard fields, composite account foreign keys, and notes |
| backend/README.md | Feature overview and startup table creation |
| README.md | Feature entry point and guide links |
| e2eTests/README.md | Test coverage |

If adding a frontend, update frontend/README.md and relevant user instructions. Otherwise, clearly state that the feature is API-only. If docs/classDiagram.md and docs/boss.md remain historical designs, retain that distinction and point to the current schema.mmd rather than claiming those designs fully match the database.

## 10. Required tests

Add feature tests under e2eTests/backend using isolated databases and the existing fixture:

1. Missing authentication is rejected with 401; missing role grants or school entitlements are rejected with 403.
2. Authorized ordinary roles can read all records in their school but cannot create, update, or delete.
3. admin and super_admin still require the school's Template entitlement for CRUD.
4. Revoking role or school access immediately blocks requests using an existing login token.
5. Re-enabling a school entitlement preserves records but does not restore ordinary roles' previous manual grants.
6. Forged schoolCode, userCode, author, or updatedBy values cannot override server attribution.
7. When a second administrator in the same school edits a record, author/user_code stay unchanged and updated_by identifies that editor.
8. Another school cannot read, update, or delete a record by ID, even if it has matching userCode or roleCode values.
9. Developers can read across schools and filter by school; disabling the Developer account immediately blocks access.
10. Pagination, invalid IDs, missing fields, details validation, partial updates, and 404 after deletion match the documentation.
11. PRAGMA foreign_key_check reports no violations. The endpoint catalog contains actual routes and filters management endpoints by identity.

Run npm test from the project root. If the environment prevents the test runner from spawning child processes, run each file with `node --test --experimental-test-isolation=none <test-file>`. Run relevant frontend checks only when frontend code changes.

## 11. Copyable AI task template

```text
Follow docs/new_template_guide.en.md and the existing activity implementation
to add a new feature.

Template code: tpl_report
Template name: Report
Business table: report
School API resource: /api/reports
Creation API: /api/import/reports
Developer read API: /api/developer/reports
Business fields: title, description, details (extend as required)

Every new business table must retain id, school_code, user_code, author,
updated_by, create_at, and update_at. Set identity fields on the server
and use composite foreign keys to enforce same-school account references.
Authorized ordinary roles can read all same-school records.
Only school administrators can write. Developer access is read-only
across schools. Reuse the shared Template authorization middleware.
Do not enable the feature for all schools automatically.
Do not delete business records when Template access is revoked.
Complete route registration, the endpoint catalog, schema.mmd,
documentation, and tests, and report the validation results.
```
