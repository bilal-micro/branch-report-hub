# Pre-Publish Audit — `BranchReportHub` (branch-report-hub)

> **Historical note:** This snapshot was originally taken when the project was named `WaterCompanySharedFolder` (repository `File-Sharing`). Paths and identifiers below have been updated to `BranchReportHub` (`branch-report-hub`); the namespace/branding findings in M2 were corrected during the rename.
>
> **Remediation status (2026-12-27, working tree):** Code-side fixes applied — secrets moved to `AppConfig`/`App.config`, OAuth JSONs removed and ignored, lab passwords hashed, admin auth configured, signing metadata/`Image1.png` removed, `LICENSE` added. **Still required by owner:** rotate leaked Google/Firebase/admin secrets, scrub git history (`git filter-repo`), and force-push. XAML `PasswordBox`/handler wiring tracked in `Plans/Logic/2026-12-27_15_53_UI_PROMPT_PLAN.md`.
>
> **Read-only audit performed on 2026-12-27** against `main` @ `1f6b653dd06071f72bda993d6f0d8dc06994cdfd`.
> **No application source, config, or credential file was modified.** Every finding below was verified directly in the tracked files.
> **All secret values are redacted in this document.** Line references are provided so the owner can locate and rotate them.

## Severity Summary

| ID | Severity | Finding | Location(s) |
| --- | --- | --- | --- |
| C1 | Critical | Three committed, byte-identical Google OAuth 2.0 `installed` client secret JSON files | `BranchReportHub/APIDrive.json:1`, `APIGmail.json:1`, `APIGmial.json:1` |
| C2 | Critical | Hardcoded Firebase Realtime Database auth secret and database URL (4 occurrences) + Storage bucket name | `PushData/PushData.cs:23-24`, `Download/getDataAccounts.cs:20-21,45-46,67-68`, `PushData/UploadFile.cs:32`, `Download/getFiles.cs:33,59` |
| C3 | Critical | Hardcoded `Admin` password and plaintext lab password storage/display | `UserEnter.xaml.cs:33`, `PushData/Account.cs:11-12`, `PushData/PushData.cs:34`, `AddUser.xaml.cs:38` |
| M1 | Medium | Personal local path, code-signing certificate thumbprint, key-file reference | `BranchReportHub.csproj:18,55,58` |
| M2 | Medium | Client-specific branding and legacy namespace mismatch | `GoogleApi/SendEmail.cs:15`, `GoogleApi/UploadFileDrive.cs:17`, `MainWindow.xaml:38`, `BranchReportHub.csproj:67`, `App.xaml:1,4`, `MainWindow.xaml:7`, `UserEnter.xaml:7`, `AddUser.xaml:7`, `addData.xaml:7` |
| L1 | Low | Repository hygiene: tracked `.vs/` state, unused asset, weak commit history, stub README, missing license | `.vs/BranchReportHub/FileContentIndex/*`, `Image1.png`, `README.md`, `.gitignore` |

---

## C1 — Committed Google OAuth 2.0 Client Secret Files (Critical)

Three JSON files (OAuth `installed` desktop client schema) are tracked in git and are **byte-identical**:

| File | Size | SHA-256 (first 12) | Read by |
| --- | --- | --- | --- |
| `BranchReportHub/APIDrive.json` | 413 B | `f6363feaf4e4` | `GoogleApi/UploadFileDrive.cs:99` (`new FileStream(@"./APIDrive.json", ...)`) |
| `BranchReportHub/APIGmail.json` | 413 B | `f6363feaf4e4` | `GoogleApi/SendEmail.cs:29` (`new FileStream(@"./APIGmail.json", ...)`) |
| `BranchReportHub/APIGmial.json` | 413 B | `f6363feaf4e4` | **Unreferenced** by any `.cs`, `.xaml`, `.csproj`, or `.config` file (typo duplicate) |

- Each file contains OAuth client metadata including `client_id`, `client_secret`, `auth_uri`, `token_uri`, and redirect URIs (`<REDACTED>`).
- `APIGmial.json` is tracked in git but not listed in `BranchReportHub.csproj` (`APIDrive.json` and `APIGmail.json` are listed at lines 340–341).
- **Impact:** any clone of this repository grants access to the OAuth client secret. Desktop (`installed`) clients cannot keep secrets confidential, but committing them still enables quota abuse and impersonation of the app identity.
- **Action:** delete/rotate the OAuth client in Google Cloud Console, purge all three files from git history, and stop committing them (`*.json` credential files belong in `.gitignore`).

## C2 — Hardcoded Firebase Secret & Endpoints (Critical)

| Item | Occurrences (all redacted here) |
| --- | --- |
| Firebase Realtime Database auth secret (`AuthToken`) | `PushData/PushData.cs:23`, `Download/getDataAccounts.cs:20`, `Download/getDataAccounts.cs:45`, `Download/getDataAccounts.cs:67` |
| Firebase Realtime Database base URL (`BaaePath`, typo in source) | `PushData/PushData.cs:24`, `Download/getDataAccounts.cs:21`, `Download/getDataAccounts.cs:46`, `Download/getDataAccounts.cs:68` |
| Firebase Storage bucket name | `PushData/UploadFile.cs:32`, `Download/getFiles.cs:33`, `Download/getFiles.cs:59` |

- The app instantiates `FirebaseConfig { AuthSecret = ..., BasePath = ... }` and `FirebaseStorage(bucket)` inline in every method instead of reading configuration.
- There are **zero** calls to `Environment.GetEnvironmentVariable` or `ConfigurationManager.AppSettings` in the repository; the only `Environment` usage is `GetFolderPath` for `Desktop` and `Personal` (`Download/getFiles.cs:23`, `GoogleApi/UploadFileDrive.cs:101`, `GoogleApi/SendEmail.cs:31`).
- **Impact:** anyone with read access to the repository can read and write the Firebase database and storage bucket.
- **Action:** rotate/revoke the Firebase database secret, lock down database rules, and move values to runtime configuration in a separate code PR.

## C3 — Hardcoded Admin Credentials & Plaintext Lab Passwords (Critical)

- `UserEnter.xaml.cs:33` — hardcoded `Admin` username and password comparison (`Pass.Text.Trim() == "<REDACTED>"`).
- `PushData/Account.cs:11-12` — `Account` model stores `Name` and `Password` as plain strings.
- `PushData/PushData.cs:34` — writes the `Account` object (including plaintext password) to `Accounts/{account.Name}` in Firebase Realtime Database.
- `AddUser.xaml.cs:38` — renders `account.Name + "      " + account.Password` into the `ListAccounts` ListView (plaintext passwords shown to admins).
- `UserEnter.xaml:25` — password field is a plain `TextBox` (not `PasswordBox`), so the password is visible while typing.
- **Impact:** plaintext credentials at rest and on screen; hardcoded admin password cannot be rotated without a rebuild.
- **Action:** rotate the admin password, hash lab passwords, migrate the `Admin` account to the same validated store, and switch to `PasswordBox`.

## M1 — Personal Local Path & Signing Material (Medium)

- `BranchReportHub.csproj:18` — `<PublishUrl>` contains a personal local path referencing a user profile and OneDrive desktop (`<USER>\OneDrive\Desktop\BranchReportHubs\`).
- `BranchReportHub.csproj:55` — `<ManifestCertificateThumbprint>` (click-once signing thumbprint, value redacted here).
- `BranchReportHub.csproj:58` — `<ManifestKeyFile>BranchReportHub_TemporaryKey.pfx</ManifestKeyFile>` references a PFX not tracked in git. `.gitignore:160` ignores `*.pfx`, so no private key is committed — verified via `git ls-files`.
- `selectDate.xaml.cs:31` — `new getFiles("C:/")` passes a hard-coded, unused `pathOfNewFiles` argument (`getFiles.cs:14,17` stores it but never reads it).

## M2 — Client Branding & Legacy Namespace (Medium)

- Client codename `BranchReportHub` appears in `GoogleApi/SendEmail.cs:15` and `GoogleApi/UploadFileDrive.cs:17` (`ApplicationName = "BranchReportHub"`).
- Branding assets committed: `logo_branch_report_hub.jpg`, `logo_branch_report_hub.ico`, `image/logo_branch_report_hub.ico`, `image/logo_branch_report_hub.jpg`; referenced at `MainWindow.xaml:38`, `BranchReportHub.csproj:67,353,368`.
- Legacy namespace `BranchReportHub` remains in `App.xaml:1,4`, `MainWindow.xaml:7`, `UserEnter.xaml:7`, `AddUser.xaml:7`, `addData.xaml:7`, while code-behind uses `BranchReportHub` (`App.xaml.cs:10`, `MainWindow.xaml.cs:16`). This mismatch is a latent build/runtime hazard and looks unpolished publicly.
- `App.xaml.cs:19-23` defines `Application_DispatcherUnhandledException`, but `App.xaml` never wires `DispatcherUnhandledException`; the handler is dead code.
- **Portfolio copy:** README and `portfolio-meta.json` describe the product as a regional water utility workspace and do not reproduce the client codename as marketing copy; the audit records the token for the owner's decision.

## L1 — Repository Hygiene (Low)

- **Tracked Visual Studio cache:** `.vs/BranchReportHub/FileContentIndex/a6fd0afb-e81d-413a-8a83-3599e33c8ad5.vsidx`, `.vs/.../bb77365d-6133-4ec3-a828-3e954ba75b9d.vsidx`, `.vs/.../read.lock`. `.gitignore` does not ignore `.vs/`.
- **Unreferenced asset:** `BranchReportHub/Image1.png` is included as a `<Resource>` at `BranchReportHub.csproj:371` but referenced by no XAML/code.
- **Git history:** only 4 commits with non-descriptive subjects (`Initial commit`, `update`, `update`, `.`) — `git log` shows all authored 2024-02-07/08 by Bilal Hassan.
- **README stub:** root `README.md` contains only `# branch-report-hub` (14 bytes, no newline).
- **Missing files:** no `LICENSE`, no tests, no CI workflow, no `.env.example` (the app loads no `.env` anyway).
- **Packages:** `packages.config` is present; `packages/` is ignored at `.gitignore:133`, so NuGet restore is required before building.

## Confirmed Clean

- **No email addresses** in tracked source/config files (only placeholder/sanitized addresses are introduced in showcase assets).
- **No private IP addresses** in source files (the only regex hits were assembly/package version strings).
- **No `.pfx` private key** tracked (`git ls-files` confirms absence; `*.pfx` is ignored).
- **No backend/server component** — all Firebase and Google calls run from the desktop client.

---

## Manual Remediation Checklist (Owner Actions — Not Performed Here)

- [ ] **Rotate Google OAuth client** in Google Cloud Console; issue new `installed` client credentials.
- [ ] **Rotate Firebase Realtime Database secret** and revoke the old secret; tighten RTDB and Storage security rules.
- [ ] **Change the hardcoded admin password** and migrate admin auth to the same store as lab accounts.
- [ ] **Scrub git history** with `git filter-repo --path BranchReportHub/APIDrive.json --path BranchReportHub/APIGmail.json --path BranchReportHub/APIGmial.json --invert-paths` (and rotate secrets first — history rewrites do not invalidate leaked credentials).
- [ ] **Remove `.vs/` from tracking** (`git rm -r --cached .vs`) and add `.vs/`, `API*.json`, `.credentials/` to `.gitignore`.
- [ ] **Replace inline secrets** (`AuthToken`, `BaaePath`, bucket, admin password) with configuration in a separate code PR (see `.env.example` as mapping template).
- [ ] **Remove unused `APIGmial.json` and `Image1.png`** from the tree and project file.
- [ ] **Add a `LICENSE`** before publishing a public portfolio repository.
- [ ] **Re-scan before pushing:** `git grep` for the rotated values, plus `gitleaks detect` or equivalent.

### Verification Commands (Read-Only)

```bash
# Confirm no secret files remain tracked
git ls-files | grep -iE 'API.*\.json|\.lscret|\.env$|\.pfx$'

# Confirm no hardcoded Firebase token remains in source
git grep -nE 'AuthToken|AuthSecret|BaaePath' -- '*.cs'

# Inspect history for secret-file commits before rewriting
git log --all --oneline -- BranchReportHub/APIDrive.json BranchReportHub/APIGmail.json BranchReportHub/APIGmial.json
```
