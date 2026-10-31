# DamaProductD V2

Windows Forms product import daemon ported from the V1 C# application. It remains a C# application and targets `net8.0-windows`.

## What it does

- Reads product rows from SQL Server or an Excel workbook.
- Maps V1 Spanish/legacy column names to V2's provider-neutral product import fields.
- Exports a timestamped XLSX backup before sending data.
- Authenticates to `/api/v2/auth/login` and uploads XLSX batches to the V2 admin import endpoint.
- Uses an explicit company and canonical store; the backend routes publication to all mapped providers. The legacy `connectionId` configuration value is ignored for product import.
- Previews every batch. `target.commit` defaults to `false`; only set it to `true` to write products and request publication through the V2 provider adapter.
- Runs configured SQL post-sync steps only after a committed import reports no validation or provider publication errors.
- Provides manual execution, API/source checks, file logging and an optional daily schedule in the WinForms UI.
- Runs as a tray daemon: closing the window (X) keeps it running in the Windows notification area with the Fast Price icon. Double-click the icon to reopen it; its menu offers *Ejecutar importación ahora* and *Salir*, which is the only way to exit completely (it asks for confirmation while an import is running). Start it with `--minimized` (e.g. from a Startup shortcut) to launch directly into the tray. While hidden, errors are shown as tray notifications instead of blocking dialogs.
- Rotates the log file daily and deletes logs and exported XLSX backups older than `retentionDays` (default 30, `0` keeps everything).

## Configure

Create `appsettings.json` beside the project from `appsettings.json.example`. The example carries over the V1 SQL Server host/port/database/login, product mappings and 22:00 daily schedule. Review these values for the V2 deployment and set the V2 company, provider connection and store UUIDs before running.

For SAP Business One, install [product_delta.sql](../../SAP/product_delta.sql) once in the integration database. The configured `sqlQueries` then detect the day's deltas (`usp_Etiquetas_DetectarCambios`), claim a batch (`usp_Etiquetas_TomarLote @LoteId = @RunId`) and confirm only that batch after a successful publication (`usp_Etiquetas_ConfirmarLote`). `@RunId` is a per-cycle GUID passed as a SQL parameter; unconfirmed batches are reclaimed on the next cycle.

Provide secrets through process environment variables, not JSON. API credentials can also be entered into the password-protected session fields in the WinForms window and are never saved:

- `DAMAPRODUCTD_API_EMAIL`
- `DAMAPRODUCTD_API_PASSWORD`
- `DAMAPRODUCTD_SQL_PASSWORD` for a SQL Server source

V2 users need the platform-admin role because product import is an admin provisioning operation. Use a V2 account and V2 provider connection; V1 accounts and provider records are not reused.

The SQL Server password is intentionally read from `DAMAPRODUCTD_SQL_PASSWORD` rather than copied into JSON. V1's API email/password cannot be reused: V2 has separate users and JWT signing, so supply a V2 platform-admin account through the session fields or API environment variables. No secret values are checked into V2.

The sample preserves V1's SQL Server encryption settings for compatibility with its local SQL Server. For production, enable encryption and use a trusted server certificate (`encrypt: true`, `trustServerCertificate: false`).

## Run

From PowerShell at the repository root:

```powershell
$env:DAMAPRODUCTD_API_EMAIL = 'admin@example.com'
$env:DAMAPRODUCTD_API_PASSWORD = '<V2 password>'
$env:DAMAPRODUCTD_SQL_PASSWORD = '<SQL Server password>'
dotnet run --project .\V2\apps\dama-productd-v2\DamaProductD.V2.csproj
```

The daily timer runs only when `schedule.enabled` is `true`. The schedule time can also be changed in the application and is persisted to `appsettings.json`. A second process is rejected through a named Windows mutex.

## Import behavior and limits

V2's import endpoint is `POST /api/v2/admin/companies/{companyId}/import-file/products?storeId={storeId}&commit={true|false}&sync={true|false}`. The daemon sends XLSX as `application/octet-stream`, first as a preview, then with the configured commit/sync values. The backend atomically persists canonical products and independent publication jobs for all mapped connections. `queued` counts durable destinations, not completed physical screen updates. SQL post-sync runs only when synchronization was requested, at least one destination was queued and no row/provider errors were reported. Monitor failures/retries in Administrator; a queued target does not depend on the ERP pending flag for recovery. See [multiprovider operations](../../docs/MULTIPROVIDER_OPERATIONS.md).

The default batch size is 1000 rows, below V2's default 5000-row upload limit. SQL values are parameterized at the configuration boundary only by trusted configured queries; review SQL source and post-sync statements before enabling scheduled commits. Logs contain messages and counts, not credentials or JWTs.

This port does not expose provider credentials, call provider-specific routes, migrate V1 business data, or implement V1's ZKONG-specific `syncToZkong` switch. Provider publication is controlled by V2's `sync` option and the selected connection's installed adapter/capabilities.
