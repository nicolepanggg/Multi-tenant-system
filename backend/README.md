# Sheklei API

The API uses Express, SQLite, and signed JWTs. Browser login stores the JWT in an HttpOnly cookie; local automated tests may use a Bearer token. `index.js` starts the service; `app.js` exports the application factory used by tests.

## Database

The backend uses SQLite only. Run Node.js 22.13 or later and set these values in `backend/.env`, then start the backend from `backend/`:

```env
DB_TYPE=sqlite
SQLITE_PATH=./data/sheklei.sqlite
```

SQLite uses the built-in `node:sqlite` module, which may emit an experimental warning on Node 22. The directory, schema and two default administrator roles are created automatically. The file path is relative to the process working directory.

## Multiple schools

Roles and account codes are unique within each school. A user's role must belong to the same school. Login now requires `{ schoolCode, userCode, password }`; successful responses and signed JWTs include `schoolCode`. Role and user APIs use the school from the verified JWT and ignore attempts to select another school through request bodies. Both `admin` and `super_admin` are school-scoped; neither grants platform-wide access. Legacy tokens without a school are rejected, so sign in again after upgrading.

Startup creates the current multi-school tables and seeds the default school and its administrator roles. This new-system setup has no legacy migrations or migration-history table. Existing tables are not altered by `CREATE TABLE IF NOT EXISTS`; an older development database must be rebuilt separately or upgraded manually. Initialization never deletes an existing database.

From `backend/`, create a school and its first administrator with:

```powershell
node scripts/create-user.js admin "your-password" "Administrator" super_admin school-a
```

The last argument is the school code (defaults to `default`). The local script creates the school if needed, using its code as the initial Chinese name, and seeds its `admin` and `super_admin` roles. It also supports updating an existing administrator within that school. School provisioning is available through the local script or the platform developer API; school accounts cannot provision schools.

## Main endpoints

Route naming rule: every POST endpoint that imports business data must start with `/api/import/` (for example, `/api/import/users` and `/api/import/roles`). Authentication operations `/api/login` and `/api/logout` are not data imports. Template grant replacement uses PUT `/api/roles/:id/templates`.

Template access uses two grants: developers enable a template for a school ID with `node scripts/template-access.js grant <schoolId> <templateCode> [templateName]`; school administrators assign enabled templates to their own roles. `node scripts/template-access.js list` lists school IDs; `revoke` removes the school grant and its role assignments. Platform developer accounts can also manage grants through the authenticated `/api/developer` API; see the Developer section of the setup guide. See [the setup guide](../create_account.md#template-的兩步授權).

| Method | Template endpoint | Behavior |
| --- | --- | --- |
| GET | `/api/school/templates` | Administrators list developer-enabled templates for their school. |
| PUT | `/api/roles/:id/templates` | Administrators replace a same-school role's template grants with `{ "templateCodes": [...] }`; `[]` clears them. |
| GET | `/api/templates` | Users list the intersection of school and role grants. |
| GET | `/api/templates/:code` | Users read template metadata after both grants are checked; otherwise 403. Future content endpoints must enforce the same checks. |

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/login` | Public, rate limited |
| GET | `/api/auth/me` | Authenticated |
| POST | `/api/logout` | Public/idempotent |
| GET | `/api/test/generate-token/:role` | Localhost and non-production only |
| GET | `/api/users` | Admin and super admin |
| POST | `/api/import/users` | Admin and super admin; JSON upsert |
| GET | `/api/roles` | Authenticated; supplies role options for UI controls |
| POST | `/api/import/roles` | Admin and super admin; JSON upsert |
| PATCH | `/api/update/roles` | Admin and super admin; rename a custom role |
| DELETE | `/api/update/roles/:id` | Admin and super admin; delete a custom role |

`admin` and `super_admin` are protected roles and cannot be created, renamed, or deleted through the role APIs. The user import API accepts a `role` value only when it matches an existing `roles.role_code`; it also refuses to create either protected administrator account type.

The only seeded roles are `super_admin` and `admin`. All other roles must be created through `/api/import/roles` before they can be assigned to users.

User forms should load `/api/roles` and submit the selected `roleCode` as `role`. This UI control improves usability, while the API remains the authoritative validator.

## Commands

Backend API and database integration tests are in `e2eTests/backend/`. Run `npm test` from the project root or from `backend/`.

```powershell
npm install
npm run dev
npm test
npm run check
```

Platform developer accounts are stored separately from school users. Bootstrap with `node scripts/create-developer.js developer-account <password> [name]`, then POST `{ userCode, password }` to `/api/developer/login`. Every developer management request checks the active account in the database. See [Developer setup and endpoint reference](../create_account.md).
