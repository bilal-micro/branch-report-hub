# Project Context Pack — BranchReportHub

> Verified against `main` @ `1f6b653dd06071f72bda993d6f0d8dc06994cdfd` (2026-12-27). All paths are relative to `/home/belal/branch-report-hub` unless noted. Secrets are redacted throughout.

## 1. Executive Overview

**What it is:** `BranchReportHub` is a Windows desktop application (C# / WPF, .NET Framework 4.8) used by a regional water utility to exchange monthly Excel (`.xlsx`) reports between branch labs and headquarters. It has **no custom backend**; all persistence and Google Workspace operations run directly from the desktop client.

**Target users**

| Persona | Capabilities in the app |
| --- | --- |
| Branch lab user | Sign in with a lab account, upload the current month's `.xlsx` workbook, download a report from the Desktop download flow |
| Admin / HQ user | Everything a lab can do, plus create lab accounts and send a finalized workbook to a recipient's Google Drive and Gmail |

**Primary capabilities**

1. **Authentication & role gating** — hardcoded `Admin` literal or Firebase lab account lookup; `MainWindow` hides admin-only buttons for lab users.
2. **Account provisioning** — admin creates lab accounts persisted to Firebase Realtime Database (`Accounts/` and `Labs/`).
3. **Monthly report upload** — file picker → Firebase Storage `Reports/{LabLocation}:{year}-{month}.xlsx`, with a progress handler that shows `"done"` at 100%.
4. **Report download** — `Admin` downloads every lab's report for a chosen date to the Desktop; lab users attempt a single-file download.
5. **Master distribution** — upload a workbook to Google Drive v3, grant the recipient `writer` permission, and email the Drive link via Gmail v1.

## 2. Tech Stack & Runtime Topology

| Concern | Implementation | Evidence |
| --- | --- | --- |
| Language / runtime | C#, .NET Framework 4.8, `WinExe` | `BranchReportHub/BranchReportHub.csproj:8,11`; `App.config` |
| UI framework | WPF windows + shared `Application.Resources` styles | `App.xaml:6-40`, `*.xaml` |
| Solution | Visual Studio 17.2 solution, single project `BranchReportHub` | `BranchReportHub.sln` |
| Realtime database | `FireSharp` 2.0.4 (`FirebaseConfig`, `FirebaseClient`) | `BranchReportHub/packages.config`; `PushData/PushData.cs`, `Download/getDataAccounts.cs` |
| Object storage | `FirebaseStorage.net` 1.0.3 (`FirebaseStorage`, `PutAsync`, `GetDownloadUrlAsync`) | `packages.config`; `PushData/UploadFile.cs`, `Download/getFiles.cs` |
| Google Drive | `Google.Apis.Drive.v3` 1.57.0.2746 + `Google.Apis.Auth` 1.57.0 | `packages.config`; `GoogleApi/UploadFileDrive.cs` |
| Gmail | `Google.Apis.Gmail.v1` 1.57.0.2650 | `packages.config`; `GoogleApi/SendEmail.cs` |
| JSON | `Newtonsoft.Json` 13.0.1 (binding redirect in `App.config`) | `packages.config`; `App.config` |
| Tests / CI | None present | repository tree |

**Runtime topology:** single-process WPF desktop client. There are **no listening ports or servers**. Outbound HTTPS calls go to Firebase Realtime Database, Firebase Storage, Google Drive, and Gmail. OAuth tokens are cached locally on disk (`FileDataStore`), and downloaded reports are written to the Windows Desktop.

**Startup chain:** `App.xaml` (`StartupUri="UserEnter.xaml"`) → `UserEnter.xaml.cs:signIn` → `new MainWindow(role)` → navigation handlers open feature windows.

**Configuration:** `Config.cs` (`AppConfig`) reads `BranchReportHub/App.config` `<appSettings>` and environment variables (environment wins). Firebase values, Google credential paths/app name, token-store directory, and admin credentials are configured there. `.env.example` documents the keys; a `.env` file is not auto-loaded.

## 3. Repository & Module Map

```text
BranchReportHub.sln
BranchReportHub/
├── App.xaml(.cs)                    # StartupUri, shared styles, (unwired) exception handler
├── App.config                       # Runtime, binding redirect, appSettings placeholders
├── Config.cs                        # AppConfig (App.config appSettings + environment variables)
├── UserEnter.xaml(.cs)              # Sign-in window and role resolution
├── MainWindow.xaml(.cs)             # Role-gated shell and navigation handlers
├── addData.xaml(.cs)                # File picker → UploadFile
├── AddUser.xaml(.cs)                # Admin account creation + account list refresh
├── selectDate.xaml(.cs)             # Date picker → getFiles.GET
├── SendFileToMaster.xaml(.cs)       # Orchestrates Drive upload → link → Gmail send
├── PushData/
│   ├── Account.cs                   # { Name, Password } model (Password stores PBKDF2 hash)
│   ├── PushData.cs                  # Writes Accounts/{name} and Labs/{name}
│   └── UploadFile.cs                # Streams workbook to Firebase Storage
├── Security/
│   └── PasswordHasher.cs            # PBKDF2-SHA256 hash/verify + legacy plaintext migration
├── Download/
│   ├── getDataAccounts.cs           # Lists Labs/ and reads Accounts/{lab}
│   └── getFiles.cs                  # Admin batch / lab single-file download
├── GoogleApi/
│   ├── UploadFileDrive.cs           # Drive v3 upload, writer permission, list helper
│   └── SendEmail.cs                 # Gmail v1 raw Base64Url message
├── Properties/                      # AssemblyInfo, resources, settings
├── image/logo_branch_report_hub.*     # Branding assets
├── packages.config                  # NuGet dependency versions
└── BranchReportHub.csproj           # net48, WinExe (local OAuth JSONs are ignored, not tracked)
```

Full symbol and layer inventory: [`context/01_architecture_and_modules.md`](context/01_architecture_and_modules.md).

## 4. Data Models & State Persistence

| Store | Key / Path | Shape | Written by | Read by |
| --- | --- | --- | --- | --- |
| Firebase RTDB | `Accounts/{Name}` | `{ "Name": string, "Password": string }` (PBKDF2 salted hash; legacy plaintext re-hashed on login) | `PushData.Upload` (`PushData.cs`) | `getDataAccounts.getAccountData` / `GetAccounts` |
| Firebase RTDB | `Labs/{Name}` | empty string `""` | `PushData.Upload` (`PushData.cs:35`) | `getDataAccounts.Get` (`getDataAccounts.cs:30`) |
| Firebase Storage | `Reports/{LabLocation}:{year}-{month}.xlsx` | workbook bytes | `UploadFile.Upload` (`UploadFile.cs:37-39`) | Admin branch of `getFiles.GET` (`getFiles.cs:34`) |
| Firebase Storage | `Reports/{Lab}:{year}-{month}.xlsx` | workbook bytes (lab branch reads same key as admin) | `UploadFile.Upload` | `getFiles.GET` lab branch |
| Local filesystem | `%USERPROFILE%\Desktop\{Lab}.xlsx` (admin) | downloaded workbook | `getFiles.GET` (`getFiles.cs:37`) | user |
| Local filesystem | `{Desktop}{User}.xlsx` (lab; note missing `\`) | downloaded workbook | `getFiles.GET` (`getFiles.cs:63`) | user |
| Local OAuth cache | `{Personal}\.credentials\drive-dotnet-quickstart.json` | Google `FileDataStore` token | `UploadFileDrive.GetCredentials` | Drive client |
| Local OAuth cache | `{Personal}\.credentials\gmail-dotnet-quickstart.json` | Google `FileDataStore` token | `SendEmail.Send` | Gmail client |

**Key invariants / pitfalls**

- Upload filename month is **not zero-padded** (`DateTime.Today.Month`), while the admin download uses the date string's month segment (`date.Split('/')` → `arr[0]` month, `arr[2]` year, expecting `MM/DD/YYYY` from the `DatePicker`).
- Lab download now uses the same `Reports/{Lab}:{year}-{month}.xlsx` key as upload/admin batch download and saves via `Path.Combine` on the Desktop.
- Lab passwords are stored as PBKDF2-SHA256 hashes via `PasswordHasher` (legacy plaintext records are accepted once and re-hashed); the account list shows names only. Admin credentials come from `AppConfig` (`ADMIN_USERNAME` / `ADMIN_PASSWORD`), not a code literal.

Detailed traces and parsing behavior: [`context/02_flows_and_data.md`](context/02_flows_and_data.md).

## 5. External Contracts & UI Surface

### External API calls

| Operation | Code | Inputs | Result / handling |
| --- | --- | --- | --- |
| RTDB `Set("Accounts/"+name, account)` + `Set("Labs/"+name, "")` | `PushData.Upload` (`PushData.cs`) | `user`, `pass` (hashed via `PasswordHasher`) from `AddUser`; `AuthSecret` + `BasePath` from `AppConfig` | synchronous write; catch shows `"Check Your Internt Connection ...."` |
| RTDB `Get("Labs/")` | `getDataAccounts.Get` (`getDataAccounts.cs:30-36`) | none | raw JSON body parsed by string replacement, split on `:`; catch shows connectivity message |
| RTDB `Get("Accounts/{lab}")` | `getDataAccounts.getAccountData` / `GetAccounts` (`getDataAccounts.cs:55-56,79-80`) | lab name | deserialized `Account`; catch shows connectivity message |
| Storage `Child("Reports").Child(...).PutAsync(stream, token)` | `UploadFile.Upload` (`UploadFile.cs:31-39`) | local file path, `LabLocation`, current year/month | `ProgressChanged` at 100% shows `"done"` once via static `state`; empty catch |
| Storage `Child($"Reports/{lab}:{year}-{month}.xlsx").GetDownloadUrlAsync()` + `WebClient.DownloadFileTaskAsync` | `getFiles.GET` admin branch (`getFiles.cs:33-39`) | lab list from RTDB, date segments | saves to Desktop, per-lab success dialog; `404` → `"{Lab} Not Found"`, else `"Check Internet Connection"` |
| Storage `Child($"Reports/{labName}:{arr[2]}-{arr[0]}.xlsx").GetDownloadUrlAsync()` + download | `getFiles.GET` lab branch | `User`, date | saves to `Path.Combine(Desktop, labName + ".xlsx")`; `404` → `"{User} Not Found"` |
| Drive `Files.Create(...).Upload()` | `UploadFileDrive.UploadBasicImage` (`UploadFileDrive.cs:68-78`) | local path; MimeType `document/xlsx` | returns uploaded file id |
| Drive `Permissions.Create({email, type=user, role=writer})` | `UploadFileDrive.UploadBasicImage` (`UploadFileDrive.cs:80-87`) | recipient email | `SendNotificationEmail = false`; execute |
| Drive `Files.List()` loop | `UploadFileDrive.ListFiles` (`UploadFileDrive.cs:44-64`) | `PageSize=1`, `Q="mimeType='document/xlsx'"` | result not used by caller; shows `"No File Found"` if empty |
| Gmail `Users.Messages.Send(msg, "me").Execute()` | `SendEmail.Send` (`SendEmail.cs:36-41`) | raw message `To`, `Subject`, HTML body `<h1>{DriveLink}</h1>`, Base64Url encoded | synchronous send; exceptions bubble to `SendFileToMaster` catch |

### UI windows & handlers

| Window | Control / handler | Behavior |
| --- | --- | --- |
| `UserEnter.xaml(.cs)` | `signIn` | Validates non-empty fields; configured admin branch via `AppConfig` + `PasswordHasher.Verify`; otherwise loops `Labs` → `getAccountData` → verifies hash → `MainWindow(name)` |
| `MainWindow.xaml(.cs)` | constructor `MainWindow(string User)` | Collapses `CreateUserBtn`, `SendFileToMasterBtn` when `User != "Admin"` |
| `MainWindow.xaml(.cs)` | `enterData`, `CreateUser`, `Download`, `SendFile` | Opens `addData(User)`, `AddUser`, `selectDate(User)`, `SendFileToMaster` |
| `addData.xaml(.cs)` | `OpenFileDialog`, `PushData` | Picks `.xlsx`, calls `new UploadFile(path, User).Upload()` |
| `AddUser.xaml(.cs)` | `Refresh`, `CreateNew` | Lists account names only; creates account via `PushData.Upload` (hashes password) |
| `selectDate.xaml(.cs)` | `Button_Click` | `new getFiles().GET(User, datePicker.Text)` (not awaited) |
| `SendFileToMaster.xaml(.cs)` | `OpenFileDialog`, `SendEmail` | Requires path/email/subject; Drive upload → link → Gmail → `"Done"`; catch shows `ex.Message` |

## 6. Core Execution Flows (summary)

1. **Sign-in & role gate** — `UserEnter.signIn` checks configured admin credentials (`AppConfig.TryGetAdminCredentials` + `PasswordHasher.Verify`); otherwise `getDataAccounts.Get()` (`Labs/`) → `getAccountData(item)` (`Accounts/{item}`) → verifies `Name`/hashed `Password` (re-hashing legacy plaintext on success) → `MainWindow(AccountDetails.Name)`. `MainWindow` hides admin buttons for non-`Admin` (`MainWindow.xaml.cs:29-32`).
2. **Account provisioning** — `AddUser.Refresh` loads `Labs/` + `Accounts/*` (`AddUser.xaml.cs:29-44`); `CreateNew` calls `PushData.Upload` (`Account.cs` model) writing `Accounts/{Name}` and `Labs/{Name}` (`PushData.cs:32-36`).
3. **Report upload** — `MainWindow.enterData` → `addData.PushData` → `new UploadFile(path, User).Upload()` → `File.Open` (outside `try`) → `FirebaseStorage.Child("Reports").Child($"{LabLocation}:{year}-{month}.xlsx").PutAsync` → `ProgressChanged` at 100% shows `"done"` (`UploadFile.cs:23-59`).
4. **Admin batch download** — `MainWindow.Download` → `selectDate.Button_Click` → `getFiles.GET("Admin", date)`: `getDataAccounts.Get()` lists labs; for each lab `GetDownloadUrlAsync` → `WebClient.DownloadFileTaskAsync` → `Desktop\{lab}.xlsx`, success dialog, `404`/connectivity handling per lab, final `"Done"` (`getFiles.cs:20-54`).
5. **Lab download (current behavior)** — same entry point, `User != "Admin"` branch requests `Reports/{labName}:{arr[2]}-{arr[0]}.xlsx`, writes `Path.Combine(Desktop, "{labName}.xlsx")`, reports `"{User} Not Found"` / connectivity message (`getFiles.cs:55-77`).
6. **Master distribution** — `MainWindow.SendFile` → `SendFileToMaster.SendEmail`: validates inputs → `UploadFileDrive.Upload()` (OAuth via `./APIDrive.json`, upload, `writer` permission, optional `ListFiles`, returns id) → builds `https://drive.google.com/file/d/{id}/view` → `SendEmail.Send()` (OAuth via `./APIGmail.json`, raw Base64Url message) → `"Done"`; any exception shows `ex.Message` (`SendFileToMaster.xaml.cs:27-50`, `UploadFileDrive.cs:26-115`, `SendEmail.cs:25-47`).

Full call-chain diagrams: [`flows/02_auth_and_account_flow.excalidraw`](flows/02_auth_and_account_flow.excalidraw), [`flows/03_report_upload_download_flow.excalidraw`](flows/03_report_upload_download_flow.excalidraw), [`flows/04_master_drive_gmail_flow.excalidraw`](flows/04_master_drive_gmail_flow.excalidraw).

## 7. Configuration, Testing & Extension Guide

**Build prerequisites:** Windows, Visual Studio 2022 (17.2+), .NET Framework 4.8 Developer Pack, NuGet restore (`packages.config`), and local Google OAuth `installed` client files named `APIDrive.json` and `APIGmail.json` alongside the executable (ignored by git). Manifest signing is disabled by default (`SignManifests=false`).

**Configuration keys** (read by `AppConfig` from `App.config` `<appSettings>` or environment variables; documented in `.env.example`): `FIREBASE_DB_URL`, `FIREBASE_AUTH_SECRET`, `FIREBASE_STORAGE_BUCKET`, `GOOGLE_DRIVE_CREDENTIALS_PATH`, `GOOGLE_GMAIL_CREDENTIALS_PATH`, `GOOGLE_APP_NAME`, `GOOGLE_TOKEN_STORE_DIR`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `REPORT_DOWNLOAD_DIR`.

**Testing:** no test project, no CI workflow, and no test runner configuration exist. Manual verification via the WPF UI; deterministic walkthroughs are modeled in `showcase/demo.html` and `showcase/FlowSimulator.tsx`.

**Resolved security remediation (see `docs/PRE_PUBLISH_AUDIT.md` for history):**

- Inline credentials/URLs replaced with `AppConfig`; committed OAuth JSONs removed and ignored.
- Lab passwords hashed with `PasswordHasher`; account list shows names only; admin auth moved to configuration.
- Remaining owner action (UI chat): switch password fields to `PasswordBox` and wire `DispatcherUnhandledException` — see `Plans/Logic/2026-12-27_15_53_UI_PROMPT_PLAN.md`.
- Zero-pad month in report filenames so `year-month` is consistently formatted.
- `await` `getFiles.GET` from `selectDate`, use cancellation and `using` for streams/`WebClient`, remove empty catches and latency-prone N+1 FireSharp client creation.
- Fix `Firebase RTDB` JSON parsing (deserialize to a dictionary instead of string replacement), fix MIME type to `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, remove unused `ListFiles` call.
- Wire `DispatcherUnhandledException`, fix invalid `Grid.Row="3"` placements.

**Security remediation status:** code-side fixes are applied in the working tree (config loader, removed/ignored OAuth JSONs, hashed passwords, config-backed admin, signing metadata removed). Owner actions still pending: rotate leaked Google/Firebase/admin secrets, scrub git history (`git filter-repo`), force-push. Full details: [`PRE_PUBLISH_AUDIT.md`](PRE_PUBLISH_AUDIT.md).

## 8. Documentation Index

| Path | Contents |
| --- | --- |
| `docs/PROJECT_CONTEXT.md` | This master index |
| `docs/context/01_architecture_and_modules.md` | Layer/view, module map, symbol inventory, XAML structure, code-quality notes |
| `docs/context/02_flows_and_data.md` | Data schemas, storage keys, exact runtime traces, error handling, state transitions |
| `docs/flows/README.md` | Index and viewing instructions for the Excalidraw diagrams |
| `docs/flows/01_system_architecture.excalidraw` | System topology: WPF client, Firebase, local storage, Google APIs |
| `docs/flows/02_auth_and_account_flow.excalidraw` | Authentication, role gating, account creation |
| `docs/flows/03_report_upload_download_flow.excalidraw` | Upload and admin/lab download paths |
| `docs/flows/04_master_drive_gmail_flow.excalidraw` | Drive + Gmail master distribution |
| `docs/PRE_PUBLISH_AUDIT.md` | Security, secrets, PII/branding, git hygiene, remediation |
| `README.md` | Executive GitHub overview and quick start |
| `showcase/` | Offline HTML simulator, React TSX port, portfolio metadata |
| `Plans/Documentary/2026-12-27_14_45_TODO_PLAN.md` | Execution plan and traceability |
