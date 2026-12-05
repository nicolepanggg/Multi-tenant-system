## Activity Data Functionality

The `activity` table and corresponding API are available. Schools must enable `tpl_activity` to access this feature; general user roles require specific authorization to view all activities for their school. Users with `admin` or `super_admin` roles can create, modify, and delete activities. The `author` field is automatically populated based on the logged-in account. Developers have read-only access to query activities across all schools. The frontend interface for activities is not yet available; please refer to the [School Guide](create_account.md), [Developer Guide](developer_control.md), and [API List](api_list.md) for usage instructions.

## Batch User Import

The `POST /api/import/users` endpoint supports single JSON objects, JSON arrays, and file uploads (Excel `.xlsx` or JSON `.json`) via the `file` field. Each batch is limited to 200 records, with a maximum file size of 2 MiB. Records are processed individually, and the system reports the line numbers of any failed entries. School-based data isolation and administrator permission restrictions remain in effect. For details on Excel fields and Postman usage, see the [Account Guide](create_account.md#新增更新教師post-importusers); for the full response structure and limitations, refer to the [API List](api_list.md#用戶批次匯入post-apiimportusers). This feature is currently accessible only via the API.

## Testing

Run `npm test` to execute backend API and SQLite tests; use `npm run test:browser` for Chromium tests, or `npm run test:all` to run the entire test suite. Before running browser tests for the first time, you must install the browser using `npx playwright install chromium`. For information on test coverage and pending UI workflows, please consult the [Testing Documentation](e2eTests/README.md).

## Getting Started with Development

Install all dependencies from the project root directory:

```powershell
npm ci
```

Dependencies are managed centrally via npm workspaces, with the `package-lock.json` file maintained only at the root level. To add new dependencies, use `npm install <package> --workspace backend` or `npm install <package> --workspace frontend`. npm attempts to share dependencies in the root `node_modules` directory whenever possible; however, in cases of version conflicts, dependencies may be retained within subdirectories.

To start both the backend and frontend simultaneously:

```powershell
npm run dev:full
```

You can also use `npm run dev` to launch both. The frontend is available at http://localhost:4174, and the backend at http://localhost:3000. Press Ctrl+C to stop both; terminating either process will automatically stop the other.

The backend utilizes SQLite, with database configurations defined in `backend/.env`. You can configure this using `DB_TYPE=sqlite` and `SQLITE_PATH=./data/sheklei.sqlite`.

To start components individually, use `npm run dev:backend` or `npm run dev:frontend`.

## Usage on Another Computer

1. Install Node.js version 22.13 or higher (which includes npm) and obtain the project source code.
2. Run `npm ci` once from the project root directory. This installs all dependencies for the root, backend, and frontend; there is no need to run separate installations for each, nor is it necessary to copy the `node_modules` folder.
3. Copy `backend/.env.example` to `backend/.env` and adjust the database settings and JWT secret to suit the new environment. Note that the `.env` file is not included in Git.
4. Run `npm run dev:full` from the project root directory to launch both the frontend and backend.
