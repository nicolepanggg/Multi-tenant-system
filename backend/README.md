# Sheklei API

The API uses Express, SQLite, and signed JWTs. Browser login stores the JWT in an HttpOnly cookie; local automated tests may use a Bearer token. `index.js` starts the service; `app.js` exports the application factory used by tests.

School administrators can reset an ordinary same-school user's password with `PATCH /api/users/:userCode/password` and `{ "password": "new password" }`. It preserves profile fields, rejects protected accounts, and increments users.session_version to invalidate that user's previous cookies and Bearer tokens. School authentication checks active account/school status and the token's sessionVersion against the database; older tokens default to version 0. User imports and local administrator password updates also increment the version. Startup adds the column to existing databases. Local test tokens (userId 0) remain a non-production testing exception.

## Database

The backend uses SQLite only. Run Node.js 22.13 or later and set these values in `backend/.env`, then start the backend from `backend/`:

```env
DB_TYPE=sqlite
SQLITE_PATH=./data/sheklei.sqlite
```

SQLite uses the built-in `node:sqlite` module, which may emit an experimental warning on Node 22. The directory, schema and two default administrator roles are created automatically. The file path is relative to the process working directory.

## Multiple schools

Roles and account codes are unique within each school. A user's role must belong to the same school. Login now requires `{ schoolCode, userCode, password }`; successful responses and signed JWTs include `schoolCode`. Role and user APIs use the school from the verified JWT and ignore attempts to select another school through request bodies. Both `admin` and `super_admin` are school-scoped; neither grants platform-wide access. Legacy tokens without a school are rejected, so sign in again after upgrading.

Startup creates the current multi-school tables and seeds the default school and its administrator roles. It adds role_name_chi and session_version to older role/user tables when missing. ID-based template grant tables are no longer automatically migrated or backed up at startup; use a database with the current school_code/role_code schema. Existing legacy grant tables require a separate manual migration or database rebuild: CREATE TABLE IF NOT EXISTS does not alter them. Initialization never deletes an existing database.

From `backend/`, create a school and its first administrator with:

```powershell
node scripts/create-user.js admin "your-password" "Administrator" super_admin school-a
```

The last argument is the school code (defaults to `default`). The local script creates the school if needed, using its code as the initial Chinese name, and seeds its `admin` and `super_admin` roles. It also supports updating an existing administrator within that school. School provisioning is available through the local script or the platform developer API; school accounts cannot provision schools.

## Main endpoints

Activities are stored in `activity` and gated by the shared `requireTemplateAccess(db, 'tpl_activity')` middleware. GET `/api/activities` and `/api/activities/:id` let authorized school users read all activities in their own school; POST `/api/import/activities`, PATCH and DELETE `/api/activities/:id` additionally require school admin roles. Creation returns 201. Author, school and creator come from the signed-in account; updates preserve the author and set updatedBy. Details is a JSON object stored as TEXT, replaced as a whole on PATCH. Lists use limit (default 50, maximum 200) and offset (default 0).

Active developers can GET `/api/developer/activities` (optional schoolCode filter) and `/api/developer/activities/:id` across schools without template checks. These are read-only platform endpoints, not mounted under the shared per-school developer router. Revoking template access preserves activity records. See [API reference](../api_list.md) for payloads and [schema diagram](db/schema.mmd) for account foreign keys. Startup creates the new activity table without requiring template grants to exist.

Route naming rule: every POST endpoint that imports business data must start with `/api/import/` (for example, `/api/import/users` and `/api/import/roles`). Authentication operations `/api/login` and `/api/logout` are not data imports. Template grant replacement uses PUT `/api/roles/:id/templates`.

Template access uses two grants: developers enable a template for a school ID with `node scripts/template-access.js grant <schoolId> <templateCode> [templateName]`; school administrators assign enabled templates to their own roles. `node scripts/template-access.js list` lists school IDs; `revoke` removes the school grant and its role assignments. Platform developer accounts can also manage grants through the authenticated `/api/developer` API; see the developer guide. See [the setup guide](../developer_control.md).

Database foreign keys enforce `templates → school_templates → role_templates`. School grants use `(school_code, template_code)`; role grants use `(school_code, role_code, template_code)` and reference both the same-school role and school entitlement. Deleting a school entitlement or role cascades to its role grants. `admin` and `super_admin` automatically access their school's enabled templates without explicit role grant rows. See [the Mermaid class diagram](db/schema.mmd).

| Method | Template endpoint | Behavior |
| --- | --- | --- |
| GET | `/api/school/templates` | Administrators list developer-enabled templates for their school. |
| PUT | `/api/roles/:id/templates` | Administrators replace a same-school role's template grants with `{ "templateCodes": [...] }`; `[]` clears them. |
| PUT | `/api/roles/by-code/:roleCode/templates` | Replace the same-school role's complete manual grant list. |
| PUT | `/api/roles/by-code/:roleCode/templates/:templateCode` | Grant one enabled template; no body; idempotent. |
| DELETE | `/api/roles/by-code/:roleCode/templates/:templateCode` | Revoke one manual grant; no body; idempotent; other grants remain. Automatic administrator access remains. |
| GET | `/api/templates` | Users list the intersection of school and role grants. |
| GET | `/api/templates/:code` | Users read template metadata after both grants are checked; otherwise 403. Future content endpoints must enforce the same checks. |

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/login` | Public, rate limited |
| GET | `/api/auth/me` | Authenticated |
| POST | `/api/logout` | Public/idempotent |
| GET | `/api/test/generate-token/:role` | Localhost and non-production only |
| GET | `/api/users` | Admin and super admin |
| POST | `/api/import/users` | Admin and super admin; single/batch JSON or Excel (.xlsx) upsert |
| GET | `/api/roles` | Authenticated; supplies role options for UI controls |
| POST | `/api/import/roles` | Admin and super admin; single/batch JSON upsert |
| PATCH | `/api/update/roles` | Admin and super admin; rename a custom role |
| DELETE | `/api/update/roles/:id` | Admin and super admin; delete a custom role |

`admin` and `super_admin` are protected roles and cannot be created, renamed, or deleted through the role APIs. The user import API accepts a `role` value only when it matches an existing `roles.role_code`; it also refuses to create either protected administrator account type.

The only seeded roles are `super_admin` and `admin`. All other roles must be created through `/api/import/roles` before they can be assigned to users.

User import supports a single JSON object (existing response unchanged), a JSON array of 1–200 users, or one multipart `file` upload containing `.xlsx` or a `.json` array (maximum 2 MiB). Excel reads the first worksheet with headers `userCode` (or `userId`), `chiName`, `role`, `password`, and optional `engName`, `isActive`. Use text cells for account codes and passwords to preserve leading zeros. Excel accepts TRUE/FALSE or 1/0 for `isActive`; JSON requires booleans. Legacy `.xls` files are unsupported. Role import accepts JSON only.

Each user is saved in an independent transaction scoped to the authenticated school. Batch responses return HTTP 200 with `success`, `total`, `created`, `updated`, `failed`, and `requestId`; `report` contains failed rows only and is omitted on full success. JSON row numbers start at 1; Excel uses worksheet row numbers. Later duplicate user codes in the same batch fail. Invalid files and empty or oversized batches return 400. Updating an account resets its password and invalidates existing sessions; omitted `isActive` defaults to true and omitted `engName` becomes null. See [API formats](../api_list.md#用戶批次匯入post-apiimportusers) and [Postman instructions](../create_account.md#新增更新教師post-importusers).

User forms should load `/api/roles` and submit the selected `roleCode` as `role`. This UI control improves usability, while the API remains the authoritative validator.

## Commands

Backend API and database integration tests are in `e2eTests/backend/`. Run `npm test` from the project root or from `backend/`.

```powershell
npm install
npm run dev
npm test
npm run check
```

Platform developer accounts are stored separately from school users. Bootstrap with `node scripts/create-developer.js developer-admin <password> [name]`, then POST `{ userCode, password }` to `/api/developer/login`. Every developer management request checks the active account in the database. See [Developer setup and endpoint reference](../developer_control.md).

Activity API fields: titleEn (required on creation), titleZh, descriptionEn, descriptionZh, academicYear and period. Legacy title/description inputs are accepted as English aliases. activityCode is generated as a UUID and stays stable on edits; existing codes are preserved. Startup preserves legacy records and maps title/description to English fields; former user_code values are not treated as participants.

activity_list references activity through (school_code, activity_code); each student can appear once per activity. Roster creation is separate from submission and approval. Routes live in routes/activity-list.routes.js. All workflow APIs require login, school tpl_activity entitlement and role template access (students included).

Administrators have workflow privileges automatically. PUT /api/activity/roles/:roleCode/permissions with {"permissions":["manage","grade","submit"]} configures other roles; [] revokes them. Manage controls roster creation/deletion; grade saves scores and returns student content; submit sends grades for review. Template permission remains required.

POST .../participants accepts only userCode and starts an ungraded draft. PATCH .../participants/:participantId accepts impression/media from the participant only while content is draft, OR score from a grader after content submission; it never accepts status. Text fields are trimmed strings up to 10000 characters. Media stores links/paths only; uploading files is not included. Scores are safe integers with no additional business range restriction.

submission_status is draft/submitted. status: 0 ungraded, 1 grade draft, 2 pending review, 3 published. Student /submit-content locks content; grader /return-content requires a comment and resets status to 0. /submit-grade snapshots configured reviewers into a new approval round; no reviewers publishes immediately. /approve requires every reviewer to approve; /reject requires a comment and returns status to 1. The grade submitter can /withdraw-grade while status=2. Submitted grades and reviewer assignments are locked. Published records cannot be reopened in this version. Self grading/approval and submitter self approval are forbidden.

PUT .../:participantId/approvers is admin-only before status 2/3, preventing submitters from bypassing review by clearing assignments. Each approval round and workflow action is retained in activity_list_approvals/activity_list_events. List/detail access covers workflow staff, the student, assigned reviewers, and published entries. GET .../participants?published=true returns only status 3 and still requires authentication and template access. Participant detail includes assignments and history. No developer participant endpoints are mounted.

Startup preserves legacy identifiers, scores and text, but stores pre-workflow status in legacy_status and resets old records to ungraded content drafts, requiring the new process. Reinitialization is idempotent. Activities with roster entries return 409 on deletion; roster deletion requires an ungraded content draft. See ../api_list.md and ../create_account.md for endpoints and the Postman walkthrough.

Only the participant identified by activity_list.user_code can edit or submit their impression/media. Teachers and administrators have no content-editing override. Delegation endpoints and fresh-schema contributor tables were removed; historical activity_list_contributors rows are retained but ignored for authorization and visibility.
