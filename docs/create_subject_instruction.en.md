# AI Instructions for Creating Subject / Activity Features

[繁體中文版](create_subject_instruction.md)

Follow this document when creating a new business feature in this project, using the existing Activity feature as a reference. “Subject” is an example feature name; reading these instructions does not authorize creating a Subject table. Confirm the feature requirements and CRUD rules with the user before implementation.

Keep this document and related operational guides in `docs/`. File paths in backticks below are relative to the project root. Markdown links are relative to this document's directory, `docs/`.

## 1. Read the Project Before Starting

Read any applicable `AGENTS.md` and the following files to understand the current implementation before copying examples:

- [Existing guide to adding Templates](new_template_guide.en.md)
- [Activity routes](../backend/routes/activity.routes.js) and [Activity participant routes](../backend/routes/activity-list.routes.js)
- [Template access middleware](../backend/middlewares/template-access.js)
- [Application and route registration](../backend/app.js)
- [Table definitions](../backend/db/schema.js) and [database diagram](../backend/db/schema.mmd)
- [Dynamic API catalog](../backend/routes/endpoints.routes.js) and [API reference](api_list.md)
- [Account and Postman guide](create_account.md) and [Developer guide](developer_control.md)

## 2. Ask the User How CRUD Should Work

Review the existing requirements and ask about unresolved details together. Do not repeat questions the user has already answered. Do not treat unconfirmed business rules as user decisions.

Use this checklist when gathering requirements:

1. What are the feature's English and Chinese names, purpose, table names, API paths, and Template code? Should it use an existing Template or a new one such as `tpl_subject`?
2. Create: Who may create records? Which fields are needed and required? What are the defaults, length limits, formats, and duplicate detection rules? Are batch imports or file uploads required?
3. Read: Who may view records? May they see all records in their school, only their own records, or records for assigned users? Which search, filter, sort, and pagination options are needed?
4. Update: Who may edit records, and which fields may they change? Which states prevent editing? Does PATCH replace JSON fields completely or merge them?
5. Delete: Who may delete records? Is deletion permanent or soft? When child records exist, should deletion be blocked, should children be retained, or should deletion cascade?
6. Schema: Which main, detail, and junction tables are needed? What are the field types, foreign keys, unique constraints, and indexes? Are business codes required?
7. Are approval, publication, grading, or other workflows needed? What are their states and permitted actions? Do not add a workflow merely because Activity has one.
8. Are cross-school, read-only Developer APIs needed? If Developer writes are required, separately confirm the acting identity and author field design.

You may suggest Activity's current rules: ordinary roles with Template access may read their school's activities, while creation, updates, and deletion are restricted to school administrators. Ask the user to confirm whether the new feature should follow these rules.

Before implementation, prepare a concrete design covering table fields, relationships, a CRUD permission matrix, API methods / paths / bodies / responses, deletion rules, and state rules. While required answers are pending, continue reading and preparing the design, but do not implement business behavior that depends on those answers.

## 3. Design backend/db/schema.js

**Every table created for the new feature**, including main, detail, and junction tables, must contain these four fields. Junction tables are not exempt:

| Field | Suggested definition | Rule |
| --- | --- | --- |
| `school_code` | `TEXT NOT NULL` | Derived from the authenticated identity and used for school isolation |
| `author` | `TEXT NOT NULL` | Original creator, assigned by the backend and preserved during updates |
| `create_at` | `TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation time, preserved during updates |
| `update_at` | `TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` | Updated by the backend after each successful modification |

Use the exact database names `create_at` and `update_at`; do not rename them to `created_at` or `updated_at`. API responses may retain the existing names `createdAt` and `updatedAt`.

This requirement applies to new tables for this feature. It does not require changing all existing system tables. The junction-table exemption in the existing guide does not apply to new tables governed by this document.

The following is a design example. Adjust business fields to match the confirmed requirements:

```sql
CREATE TABLE IF NOT EXISTS subject (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_code TEXT NOT NULL REFERENCES schools(school_code),
  user_code TEXT NOT NULL,
  author TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  title TEXT NOT NULL,
  create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_code, user_code) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, author) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, updated_by) REFERENCES users(school_code, user_code)
);
```

- Follow the existing guide's rules for `user_code` and `updated_by`. Document the meaning of the record's user, original author, and last editor.
- Assign identity and timestamp fields in the backend or database. Do not allow request bodies to forge the school, author, or creation time.
- Account and business codes are generally unique within a school. Include `school_code` in their unique constraints and foreign keys. Verify that related child records belong to the same school; do not associate them using only an ID.
- Add tables to `sqliteTables` and suitable query indexes to `sqliteIndexes`. Use the existing `db.transaction` for writes involving multiple tables.
- `CREATE TABLE IF NOT EXISTS` does not upgrade existing tables. When an upgrade is required, follow the project's migration approach, preserve data, and make repeated initialization safe. Do not delete the database to perform an upgrade.

## 4. Configure Template Access

School users must have Template access before they can view feature content. Creating a table or hiding a frontend menu does not replace backend authorization.

Follow the existing `templates → school_templates → role_templates` model:

1. A Developer creates or verifies the Template catalog entry.
2. A Developer enables the Template for the selected school.
3. A school administrator grants access to ordinary roles.
4. Under the existing rules, `admin` and `super_admin` automatically have access to Templates enabled for their school, but the school entitlement must still be checked.

Use the following existing APIs with authenticated, authorized identities. Replace example codes with actual values:

```http
POST /api/developer/import/templates
Content-Type: application/json

{"templateCode":"tpl_subject","templateName":"Subject"}
```

```http
PUT /api/developer/schools/<schoolCode>/templates/tpl_subject
PUT /api/roles/by-code/<roleCode>/templates/tpl_subject
```

The two PUT requests require no body. Use a Developer identity for the first and a school administrator identity for the second. Do not enable a new feature for all schools without authorization. Revoking access must immediately prevent access while preserving business records.

## 5. Create and Register Routes in backend/routes

For example, create `backend/routes/subject.routes.js`. The following is a skeleton; all handlers still need implementation. Restricting writes to administrators is an example that must be confirmed with the user:

```js
import { requireTemplateAccess } from '../middlewares/template-access.js'

export const registerSubjectRoutes = (app, { db, auth }) => {
  const access = requireTemplateAccess(db, 'tpl_subject')

  app.get('/api/subjects', auth.requireAuth, access, listSubjects)
  app.get('/api/subjects/:id', auth.requireAuth, access, getSubject)
  app.post('/api/import/subjects', auth.requireAuth, auth.requireAdmin, access, createSubject)
  app.patch('/api/subjects/:id', auth.requireAuth, auth.requireAdmin, access, updateSubject)
  app.delete('/api/subjects/:id', auth.requireAuth, auth.requireAdmin, access, deleteSubject)
}
```

- Import and call the new route registration function in `backend/app.js`, using the existing context.
- Every school content endpoint, including lists, details, searches, and exports, must check authentication, the fixed Template entitlement, and the confirmed operation and record visibility permissions.
- Fix the Template code in the backend. Do not accept a frontend-supplied code to bypass checks.
- Include `school_code = ?` in every SELECT, UPDATE, and DELETE for school users. Derive the school for INSERT from `request.user.schoolCode`. Use parameterized SQL and an explicit allowlist of editable fields.
- Preserve `author` and `create_at` during updates. Set `updated_by` and `update_at = CURRENT_TIMESTAMP`.
- Follow the existing `/api/import/` prefix for POST. Implement single-record, batch, and file support explicitly; an import path alone does not imply file upload support.
- Add Developer query APIs only when required. Protect them with `auth.requireDeveloper`, follow the existing cross-school read-only rules, and register them before the generic `registerDeveloperRoutes`.
- Return 401 for unauthenticated requests, 403 for insufficient permission, 400 for invalid input, 404 for missing records within the school or IDs from another school, and 409 for duplicates or business conflicts. Follow project conventions for success statuses and response formats.

## 6. Update Documentation After Implementation

Completion includes the following updates, alongside the code:

1. **Update `backend/db/schema.mmd`**: Include all new tables, fields, types, primary keys, foreign keys, unique constraints, and relationships, including the four required fields on every new table. Preserve the file's current Mermaid format.
2. **Update `docs/api_list.md`**: Document actual methods, full paths, authentication and Template requirements, CRUD permissions, bodies, query parameters, response examples, error codes, and school isolation rules.
3. **Update `backend/routes/endpoints.routes.js`**: Add the new endpoints to the existing API catalog with the correct identity and scope settings. Keep `/api/endpoints` consistent with the implemented routes.
4. **Create a related operational guide in Markdown**, such as `docs/create_subject.md`: Include the feature's purpose, login steps, Template creation, school activation, role grants, Postman CRUD instructions, complete JSON examples, success and failure results, and common issues. Use test data and password placeholders. Link to `docs/api_list.md` and related guides. For links between files in `docs/`, use filenames such as `api_list.md`; for backend source links, use the `../backend/` prefix.
5. Add guides for separate import, approval, or other workflows where needed. If frontend operations are required, document the actual entry points and steps.

Guides must describe working, implemented functionality. Do not present unimplemented examples as available APIs.

## 7. Verification and Delivery Checklist

- [ ] Confirm CRUD rules, field design, record visibility, and deletion rules with the user.
- [ ] Create and register new routes, with every handler implemented.
- [ ] Include `school_code`, `author`, `create_at`, and `update_at` in every new table.
- [ ] Verify access with a valid Template entitlement, denial without a role grant, denial when the school has not enabled the Template, and denial after revocation.
- [ ] Verify that unauthenticated requests, unauthorized operations, cross-school IDs and relationships, and forged identity fields cannot expose or modify records.
- [ ] Verify successful CRUD, required fields, duplicate handling, timestamp updates, deletion restrictions, and full transaction rollback on failures involving multiple tables.
- [ ] If a database upgrade is needed, verify preservation of existing data and repeated initialization.
- [ ] Complete `backend/db/schema.mmd`, `docs/api_list.md`, the API catalog, and new guides in `docs/`. Verify that relative links point to actual files.
- [ ] Run backend tests appropriate to the changes and record the results. Explain any checks that could not be run.

When delivering the feature, list changed files, actual APIs, required initialization and authorization steps, guide locations, and verification results. Do not claim completion while required work remains unfinished.
