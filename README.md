# BranchReportHub

**Zero-server WPF desktop workspace that collects monthly Excel reports from branch labs into cloud storage and distributes finalized workbooks from HQ through Google Drive + Gmail.**

![C#](https://img.shields.io/badge/C%23-WPF-512bd4?style=flat-square&logo=dotnet&logoColor=white)
![.NET Framework](https://img.shields.io/badge/.NET%20Framework-4.8-512bd4?style=flat-square)
![Firebase](https://img.shields.io/badge/Firebase-RTDB%20%2B%20Storage-ffca28?style=flat-square&logo=firebase&logoColor=black)
![Google APIs](https://img.shields.io/badge/Google%20APIs-Drive%20v3%20%2B%20Gmail%20v1-4285f4?style=flat-square&logo=google&logoColor=white)
![Platform](https://img.shields.io/badge/Platform-Windows%20Desktop-0078d4?style=flat-square&logo=windows&logoColor=white)

> [!WARNING]
> **Do not publish this repository as-is.** It currently tracks Google OAuth client secret JSON files, a hardcoded Firebase database secret, and a hardcoded admin password. Rotate and scrub them first — see [`docs/PRE_PUBLISH_AUDIT.md`](docs/PRE_PUBLISH_AUDIT.md).

---

## The Problem

A regional water utility's branch labs produced a monthly Excel (`.xlsx`) workbook each month and sent it to headquarters by email, chat, or removable media. HQ then manually consolidated files, checked for missing branches, and redistributed the final workbook to stakeholders. The process was slow, error-prone, and left no consistent naming or audit trail.

## The Architectural Approach

`BranchReportHub` replaces that ad-hoc exchange with a **single Windows desktop client and no custom backend**:

- **Branch collection** — labs upload their `.xlsx` directly to **Firebase Storage** under a predictable monthly key (`Reports/{LabLocation}:{year}-{month}.xlsx`), tracked by a progress event.
- **Coordinated access** — **Firebase Realtime Database** stores lab accounts (`Accounts/{Name}`) and a lab roster (`Labs/{Name}`); the desktop client validates credentials at sign-in and gates admin-only controls.
- **Batch retrieval** — an `Admin` signs in, picks a date, and the client enumerates every lab, fetches each monthly report from Storage, and saves it to the local Desktop with per-lab `404` / connectivity messaging.
- **Executive distribution** — admins hand off a finished workbook to `SendFileToMaster`, which uploads it to **Google Drive API v3**, grants the recipient `writer` permission, and emails the Drive link through **Gmail API v1** (raw Base64Url message).

### Trade-offs, stated plainly

This is a **thin-client, serverless-by-omission** design. Skipping a backend removed deployment work, but pushed validation and orchestration into the desktop executable. It is a pragmatic internal tool, not a hardened multi-tenant service: credentials come from local config/environment, lab passwords are hashed, and `FireSharp` calls are still synchronous on the UI thread. These constraints are documented instead of hidden.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["WPF Desktop Client — .NET Framework 4.8"]
        UE["UserEnter.xaml.cs<br/>signIn()"]
        MW["MainWindow.xaml.cs<br/>role-gated shell"]
        AD["addData.xaml.cs<br/>+ UploadFile.cs"]
        SD["selectDate.xaml.cs<br/>+ getFiles.cs"]
        AU["AddUser.xaml.cs<br/>+ PushData.cs"]
        SF["SendFileToMaster.xaml.cs"]
        UFD["UploadFileDrive.cs<br/>Drive v3"]
        SE["SendEmail.cs<br/>Gmail v1"]
    end

    subgraph Backend["Firebase — no custom server"]
        RTDB[("Realtime Database<br/>Accounts/ · Labs/")]
        FS[("Storage<br/>Reports/")]
    end

    subgraph Local["Local Machine"]
        DESK[("Desktop<br/>*.xlsx downloads")]
        TOK[("Documents/.credentials/<br/>OAuth token cache")]
    end

    subgraph Google["Google Workspace APIs"]
        DRIVE["Drive API v3<br/>upload + writer permission"]
        GMAIL["Gmail API v1<br/>users.messages.send"]
    end

    UE -->|"Admin literal or lab lookup"| RTDB
    UE -->|"valid login"| MW
    MW -->|"Enter Data"| AD
    MW -->|"Download Data"| SD
    MW -->|"Create New User — Admin only"| AU
    MW -->|"Send To Master — Admin only"| SF
    AD -->|"Reports/{Lab}:{year}-{month}.xlsx"| FS
    SD -->|"admin: enumerate Labs/"| RTDB
    SD -->|"GetDownloadUrlAsync"| FS
    SD -->|"WebClient download"| DESK
    AU -->|"Accounts/{Name}, Labs/{Name}"| RTDB
    SF --> UFD
    SF --> SE
    UFD -->|"Files.Create + Permissions.Create"| DRIVE
    SE -->|"Users.Messages.Send"| GMAIL
    UFD -.->|"FileDataStore token"| TOK
    SE -.->|"FileDataStore token"| TOK
```

**Key implementation references:** `UserEnter.xaml.cs:29-63`, `MainWindow.xaml.cs:25-33`, `PushData/UploadFile.cs:23-59`, `Download/getFiles.cs:20-78`, `Download/getDataAccounts.cs:17-86`, `GoogleApi/UploadFileDrive.cs:26-42`, `GoogleApi/SendEmail.cs:25-42`.

---

## Core Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Lab as Lab user
    actor Admin
    participant UI as WPF Windows
    participant RTDB as Firebase RTDB
    participant FS as Firebase Storage
    participant Drive as Google Drive v3
    participant Gmail as Gmail v1

    Note over Lab,UI: 1. Sign-in and role gating
    Lab->>UI: UserEnter.signIn(lab, password)
    UI->>RTDB: getDataAccounts.Get() -> Labs/
    UI->>RTDB: getAccountData(lab) -> Accounts/{lab}
    UI->>UI: MainWindow(lab) collapses CreateUserBtn and SendFileToMasterBtn

    Note over Lab,FS: 2. Monthly report upload
    Lab->>UI: Enter Data -> addData -> UploadFile
    UI->>FS: Child("Reports/{lab}:{year}-{month}.xlsx").PutAsync(stream)
    FS-->>UI: ProgressChanged at 100% -> MessageBox "done"

    Note over Admin,FS: 3. Admin batch download
    Admin->>UI: MainWindow("Admin") -> Download Data -> selectDate
    UI->>RTDB: getDataAccounts.Get()
    loop each Lab in Labs/
        UI->>FS: GetDownloadUrlAsync(Reports/{lab}:{year}-{month}.xlsx)
        alt found
            FS-->>UI: signed download URL
            UI->>UI: WebClient.DownloadFileTaskAsync -> Desktop\{lab}.xlsx
        else HTTP 404
            UI->>UI: MessageBox "{lab} Not Found"
        else connectivity error
            UI->>UI: MessageBox "Check Internet Connection"
        end
    end

    Note over Admin,Gmail: 4. Master distribution — Admin only
    Admin->>UI: SendFileToMaster(file, email, subject)
    UI->>Drive: UploadFileDrive: Files.Create + media upload
    UI->>Drive: Permissions.Create(email, type=user, role=writer)
    Drive-->>UI: fileId
    UI->>Gmail: SendEmail: raw RFC 2822 message (Base64Url)
    Gmail-->>UI: sent -> MessageBox "Done"
```

> The Gmail message contains an HTML link (`<h1>https://drive.google.com/file/d/{fileId}/view</h1>`), not the workbook attachment. Sharing is granted through the Drive permission (`GoogleApi/UploadFileDrive.cs:80-87`, `GoogleApi/SendEmail.cs:36-41`).

---

## Engineering Highlights

1. **Role-gated navigation without a server RBAC layer** — `MainWindow(string User)` collapses `CreateUserBtn` and `SendFileToMasterBtn` whenever `User != "Admin"` (`MainWindow.xaml.cs:29-32`), so lab sessions only see `Enter Data` and `Download Data`.
2. **Dual-cloud pipeline** — collection uses `FirebaseStorage.net` (`PushData/UploadFile.cs`), while distribution uses `Google.Apis.Drive.v3` and `Google.Apis.Gmail.v1` (`GoogleApi/`), cleanly separating branch intake from HQ publishing.
3. **Progress-aware upload and batch download** — `UploadFile.Upload()` subscribes to `task.Progress.ProgressChanged` and fires a one-shot completion message at 100% (`UploadFile.cs:41-51`); `getFiles.GET()` awaits `GetDownloadUrlAsync()` then `WebClient.DownloadFileTaskAsync()` per lab and distinguishes HTTP `404` from connectivity failures (`getFiles.cs:33-51`).
4. **Local OAuth 2.0 desktop token caching** — both Google clients load `installed`-app secrets from local JSON files and persist tokens via `FileDataStore` under `Environment.SpecialFolder.Personal/.credentials/` (`UploadFileDrive.cs:95-115`, `SendEmail.cs:27-34`).
5. **Explicit Gmail raw-message encoding** — `Base64UrlEncode` builds a `To` / `Subject` / `Content-Type` raw message, converts Base64 to URL-safe characters, and sends it with `Users.Messages.Send(msg, "me")` (`SendEmail.cs:36-47`).

---

## Known Limitations & Security Observations

These are verified properties of the current source — not guesses. See [`docs/PRE_PUBLISH_AUDIT.md`](docs/PRE_PUBLISH_AUDIT.md) for the full security and pre-publish checklist.

| Area | Observation | Evidence |
| --- | --- | --- |
| Auth | Admin credentials come from `AppConfig`; lab passwords are salted PBKDF2 hashes and the account list shows names only. Password fields still use `TextBox` until the XAML follow-up lands. | `UserEnter.xaml.cs`, `Config.cs`, `Security/PasswordHasher.cs`, `AddUser.xaml.cs`, `UserEnter.xaml:25` |
| Secrets | Firebase auth secret, DB URL, bucket, and OAuth JSON paths are read from `AppConfig` (`App.config` / environment); OAuth JSON files were removed from the tree and `API*.json` is ignored. Leaked historical values still require rotation + history scrub (see audit). | `Config.cs`, `App.config`, `.gitignore`, `docs/PRE_PUBLISH_AUDIT.md` |
| Lab download path | Labs upload as `Reports/{Lab}:{year}-{month}.xlsx`, but the non-admin download branch requests `Reports/{User}.xlsx`; its Desktop save path also omits the `\` separator. | `UploadFile.cs:37-38`, `getFiles.cs:60-63` |
| Async handling | `getFiles.GET()` is `async Task` but is called without `await` from `selectDate.Button_Click`; `File.Open` in `UploadFile.Upload()` sits outside its `try`; `catch` blocks are empty. | `selectDate.xaml.cs:31-32`, `UploadFile.cs:26-57` |
| Data parsing | `getDataAccounts.Get()` derives the lab list by string-replacing the raw `FireSharp` JSON body (`Labs/`) and calling `Remove(len - 1, 1)`. | `getDataAccounts.cs:30-36` |
| Date format | Report filenames use `DateTime.Today.Month` without zero-padding (`2026-2`, not `2026-02`). | `UploadFile.cs:27-38` |
| MIME type | Drive uploads and listing use non-standard MIME type `document/xlsx`. | `UploadFileDrive.cs:52,70,74` |
| Dead / mismatched code | `FileDataStore` token paths, `ListFiles` loop result, `pathOfNewFiles` ctor argument (`"C:/"`) are unused; `Application_DispatcherUnhandledException` is never wired. | `UploadFileDrive.cs:36-41`, `selectDate.xaml.cs:31`, `App.xaml:1`, `App.xaml.cs:19-23` |
| Tests / CI | No automated test project or CI workflow exists. | repository tree |

---

## Annotated Directory Structure

```text
branch-report-hub/
├── README.md                          # This document
├── .env.example                       # Future config template (app loads no .env yet)
├── .gitignore                         # Visual Studio / NuGet ignores (includes .vs/)
├── BranchReportHub.sln       # VS 2022 solution (17.2+)
├── docs/
│   ├── PRE_PUBLISH_AUDIT.md           # Security, secrets, PII, and git-hygiene checklist
│   ├── PROJECT_CONTEXT.md             # Master context pack index
│   ├── context/                       # Architecture/module and flow/data deep dives
│   └── flows/                         # Excalidraw v2 diagrams + index
├── showcase/
│   ├── demo.html                      # Offline interactive flow simulator (HTML/CSS/SVG/JS)
│   ├── simulation.svg                 # Animated SVG: Standard Report Flow (renders in README)
│   ├── simulation-batch.svg           # Animated SVG: Admin Batch Sync
│   ├── simulation-errors.svg          # Animated SVG: Missing Report & Errors
│   ├── FlowSimulator.tsx              # React + TypeScript + Tailwind port
│   └── portfolio-meta.json            # GitHub/portfolio metadata
└── BranchReportHub/
    ├── App.xaml / App.xaml.cs         # Application resources and StartupUri=UserEnter.xaml
    ├── App.config                     # .NET 4.8 runtime + appSettings placeholders + Newtonsoft binding redirect
    ├── Config.cs                      # AppConfig: reads App.config appSettings / environment variables
    ├── UserEnter.xaml(.cs)            # Sign-in window: config-backed admin or Firebase lab lookup
    ├── MainWindow.xaml(.cs)           # Role-gated navigation shell
    ├── addData.xaml(.cs)              # Excel file picker -> UploadFile
    ├── AddUser.xaml(.cs)              # Admin account creation + account list
    ├── selectDate.xaml(.cs)           # Date picker -> getFiles.GET(user, date)
    ├── SendFileToMaster.xaml(.cs)     # Upload to Drive, build link, send Gmail
    ├── PushData/
    │   ├── Account.cs                 # { Name, Password } model (Password stores a salted hash)
    │   ├── PushData.cs                # Writes Accounts/{name} and Labs/{name} via FireSharp
    │   └── UploadFile.cs              # Uploads Reports/{lab}:{year}-{month}.xlsx to Storage
    ├── Security/
    │   └── PasswordHasher.cs          # PBKDF2-SHA256 hash/verify with legacy plaintext migration
    ├── Download/
    │   ├── getDataAccounts.cs         # Reads Labs/ list and Accounts/{lab} records
    │   └── getFiles.cs                # Admin batch download / lab single-file download
    ├── GoogleApi/
    │   ├── UploadFileDrive.cs         # Drive v3 upload + writer permission + list helper
    │   └── SendEmail.cs               # Gmail v1 raw Base64Url message sender
    ├── Properties/                    # AssemblyInfo, resources, settings
    ├── image/                         # Branding assets (logo_branch_report_hub.*)
    ├── packages.config                # NuGet: FireSharp, FirebaseStorage.net, Google.Apis.*, Newtonsoft.Json
    └── BranchReportHub.csproj
```

---

## Quick Start

> **Target platform:** Windows only (WPF on .NET Framework 4.8). Requires **Visual Studio 2022 (17.2+)** with the **.NET Framework 4.8 Developer Pack** and Windows desktop workload.

1. **Restore NuGet packages** (packages are not tracked):
   ```powershell
   nuget restore BranchReportHub.sln
   ```
   Or open the solution in Visual Studio and let Package Restore run (`FireSharp 2.0.4`, `FirebaseStorage.net 1.0.3`, `Google.Apis.Drive.v3 1.57.0.2746`, `Google.Apis.Gmail.v1 1.57.0.2650`, `Newtonsoft.Json 13.0.1`).
2. **Provide OAuth credentials locally** — mint your own Google Cloud OAuth `installed` client JSON files and place them next to the built executable / working directory as `APIDrive.json` and `APIGmail.json` (or set `GOOGLE_DRIVE_CREDENTIALS_PATH` / `GOOGLE_GMAIL_CREDENTIALS_PATH`). These names are ignored by `.gitignore`; never commit them.
3. **Configure Firebase and admin credentials** — set `FIREBASE_DB_URL`, `FIREBASE_AUTH_SECRET`, `FIREBASE_STORAGE_BUCKET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD` in `BranchReportHub/App.config` `<appSettings>` or as environment variables with the same names (see `.env.example`).
4. **Build and run from Visual Studio.** Manifest signing is disabled by default; enable signing locally only if you provide your own certificate.
5. **Sign in** with the configured admin credentials or a lab account created under `Accounts/` and listed under `Labs/` in your Firebase project. Lab passwords are salted PBKDF2 hashes (legacy plaintext records are re-hashed on first successful sign-in).

**Tests:** none exist in this repository. Verification is manual, and the interactive showcase below visualizes the verified code paths.

---

## Interactive Showcase

![Standard Report Flow simulation](showcase/simulation.svg)

The diagram above is a **zero-JavaScript animated SVG** (CSS + SMIL) that autoplays natively on GitHub and traces Scenario 1 below. All payloads are sanitized placeholders.

<details>
<summary><strong>Scenario 2 — Admin Batch Sync (animated SVG)</strong></summary>

![Admin Batch Sync simulation](showcase/simulation-batch.svg)

</details>

<details>
<summary><strong>Scenario 3 — Missing Report &amp; Error Handling (animated SVG)</strong></summary>

![Missing Report & Error Handling simulation](showcase/simulation-errors.svg)

</details>

Open [`showcase/demo.html`](showcase/demo.html) directly in any modern browser — it is a **zero-dependency, offline** dark-mode simulator of the real topology with animated data packets and a live event log.

- **Scenario 1 — Standard Report Flow:** lab login → role-gated shell → `.xlsx` upload → admin download → Drive + Gmail distribution.
- **Scenario 2 — Admin Batch Sync:** `getFiles.GET("Admin", date)` enumerates `Labs/` and pulls four sample branch reports to the Desktop.
- **Scenario 3 — Missing Report & Error Handling:** `404` (`"Lab_East Not Found"`), connectivity failure (`"Check Internet Connection"`), successful continuation, and the non-admin path-mismatch warning.

Controls include **Play / Pause**, **Reset**, and a **1× / 2× speed** toggle. The React + TypeScript + Tailwind component [`showcase/FlowSimulator.tsx`](showcase/FlowSimulator.tsx) reuses the same topology and scenarios for embedding in `belal-hassan.com`; [`showcase/portfolio-meta.json`](showcase/portfolio-meta.json) holds the GitHub/portfolio metadata.

> **Demo GIF slot:** The inline SVG simulations above render natively on GitHub without a GIF. If a video/GIF capture is ever desired, record a 15-second capture of `showcase/demo.html` at 1280×720 and save it as `docs/assets/demo.gif`, then add `![Demo](docs/assets/demo.gif)` here.

---

## Documentation & Diagrams

| Document | What it covers |
| --- | --- |
| [`docs/PRE_PUBLISH_AUDIT.md`](docs/PRE_PUBLISH_AUDIT.md) | Security findings, secret exposure, PII/branding review, git hygiene, remediation checklist |
| [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) | Executive context pack index: stack, module map, data models, contracts, flows, extension guide |
| [`docs/context/01_architecture_and_modules.md`](docs/context/01_architecture_and_modules.md) | Layer architecture, window/event inventory, class and method responsibilities |
| [`docs/context/02_flows_and_data.md`](docs/context/02_flows_and_data.md) | Data shapes, storage keys, and step-by-step runtime traces with call chains |
| [`docs/flows/README.md`](docs/flows/README.md) | Index of the four Excalidraw v2 flow diagrams and how to open them |

Excalidraw diagrams (open on [excalidraw.com](https://excalidraw.com) or with the VS Code Excalidraw extension):

1. [`docs/flows/01_system_architecture.excalidraw`](docs/flows/01_system_architecture.excalidraw)
2. [`docs/flows/02_auth_and_account_flow.excalidraw`](docs/flows/02_auth_and_account_flow.excalidraw)
3. [`docs/flows/03_report_upload_download_flow.excalidraw`](docs/flows/03_report_upload_download_flow.excalidraw)
4. [`docs/flows/04_master_drive_gmail_flow.excalidraw`](docs/flows/04_master_drive_gmail_flow.excalidraw)

---

## Tech Stack (verified from `packages.config` / `.csproj`)

| Layer | Technology | Version |
| --- | --- | --- |
| Runtime / UI | .NET Framework, C#, WPF (`WinExe`) | 4.8 |
| Realtime Database | `FireSharp` | 2.0.4 |
| Object Storage | `FirebaseStorage.net` | 1.0.3 |
| Google Drive | `Google.Apis.Drive.v3` | 1.57.0.2746 |
| Gmail | `Google.Apis.Gmail.v1` | 1.57.0.2650 |
| Google core | `Google.Apis`, `Google.Apis.Auth`, `Google.Apis.Core` | 1.57.0 |
| JSON | `Newtonsoft.Json` | 13.0.1 |

---

## License

Licensed under the [MIT License](LICENSE).
