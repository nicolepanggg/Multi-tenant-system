# Sheklei API

The API uses Express, MySQL and signed JWTs. Browser login stores the JWT in an HttpOnly cookie; local automated tests may use a Bearer token. `index.js` starts the service; `app.js` exports the application factory used by tests.

## Main endpoints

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

```powershell
npm install
npm run dev
npm test
npm run check
```
