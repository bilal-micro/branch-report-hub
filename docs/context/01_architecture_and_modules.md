# Architecture & Module Deep Dive

> Companion to [`../PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md). All symbols and line references verified against source at `1f6b653`. Secrets are redacted.

## 1. Layered View

```text
┌──────────────────────────── Presentation (WPF) ────────────────────────────┐
│ App.xaml (StartupUri=UserEnter.xaml, shared styles)                        │
│ UserEnter ──► MainWindow ──┬──► addData ──► UploadFile                     │
│                            ├──► selectDate ──► getFiles                    │
│                            ├──► AddUser ──► PushData                       │
│                            └──► SendFileToMaster ──► UploadFileDrive       │
│                                                └──► SendEmail              │
└────────────────────────────────────────────────────────────────────────────┘
                 │                         │                       │
                 ▼                         ▼                       ▼
     Firebase Realtime DB        Firebase Storage         Google Drive v3 / Gmail v1
     (FireSharp: Accounts/,      (FirebaseStorage.net:   (Google.Apis + OAuth 2.0
      Labs/)                       Reports/)               FileDataStore cache)
```

The app has **no domain/service container or DI**: windows instantiate service classes directly with `new`. Dependencies are one-directional and small enough to map by hand (table below).

## 2. Module & Symbol Inventory

### Presentation windows

| File | Class | Key symbols | Responsibilities | Calls |
| --- | --- | --- | --- | --- |
| `App.xaml` | (generated `water_company_data_transfeer.App`) | `StartupUri="UserEnter.xaml"`, styles `ButtonHeader`, `Texts`, `TextsBox`, `ListViews`, implicit `Border` style | App resources and launch window | — |
| `App.xaml.cs` | `WaterCompanySharedFolder.App` | `Application_DispatcherUnhandledException` | Global exception dialog handler — **not wired** in `App.xaml` | — |
| `UserEnter.xaml(.cs)` | `WaterCompanySharedFolder.UserEnter` | `signIn(object, RoutedEventArgs)` | Validate non-empty fields; check `Admin` literal; else resolve lab via `getDataAccounts` and open `MainWindow` | `getDataAccounts.Get`, `getDataAccounts.getAccountData`, `MainWindow` |
| `MainWindow.xaml(.cs)` | `WaterCompanySharedFolder.MainWindow` | ctor `MainWindow(string User)`, `User` property, `enterData`, `CreateUser`, `Download`, `SendFile` | Role-gated shell; collapses `CreateUserBtn` & `SendFileToMasterBtn` for non-admin | `addData`, `AddUser`, `selectDate`, `SendFileToMaster` |
| `addData.xaml(.cs)` | `WaterCompanySharedFolder.addData` | ctor `addData(string User)`, `OpenFileDialog`, `PushData` | Pick `.xlsx` and trigger upload | `UploadFile` |
| `AddUser.xaml(.cs)` | `WaterCompanySharedFolder.AddUser` | ctor `AddUser()` → `Refresh`, `CreateNew` | Show accounts list; create account and refresh | `getDataAccounts.Get`, `GetAccounts`, `PushData.Upload` |
| `selectDate.xaml(.cs)` | `WaterCompanySharedFolder.selectDate` | ctor `selectDate(string user)`, `Button_Click` | Date picker entry point for downloads | `getFiles("C:/").GET(User, datePicker.Text)` |
| `SendFileToMaster.xaml(.cs)` | `WaterCompanySharedFolder.SendFileToMaster` | `OpenFileDialog`, `SendEmail` | Validate inputs, upload to Drive, build link, email, show `"Done"` | `UploadFileDrive.Upload`, `SendEmail.Send` |

### Core logic classes

| File | Class | Key symbols | Responsibilities | External dependency |
| --- | --- | --- | --- | --- |
| `PushData/Account.cs` | `pushData.Account` (`internal`) | `Name`, `Password`, ctor | Plain DTO serialized to Firebase RTDB | — |
| `PushData/PushData.cs` | `pushData.PushData` (`internal`) | `Upload()` | Build `FirebaseConfig` from literals; `Set("Accounts/"+name, account)`; `Set("Labs/"+name, "")` | FireSharp |
| `PushData/UploadFile.cs` | `pushData.UploadFile` (`internal`) | static `state`, ctor `(pathFile, LabLocation)`, `Upload()` | Open file stream; `FirebaseStorage(bucket).Child("Reports").Child($"{LabLocation}:{year}-{month}.xlsx").PutAsync`; `ProgressChanged` 100% dialog | FirebaseStorage.net |
| `Download/getDataAccounts.cs` | `Download.getDataAccounts` (`internal`) | `Get()`, `getAccountData(lab)`, `GetAccounts(labs)` | List lab names from `Labs/`; fetch one or many `Accounts/{lab}` records; each method creates its own client | FireSharp |
| `Download/getFiles.cs` | `Download.getFiles` (`internal`) | ctor `(pathOfNewFiles)` (unused), `async Task GET(User, date)` | Admin: enumerate labs, resolve download URL, download to Desktop, per-lab error handling, final `"Done"`. Lab: single key `Reports/{User}.xlsx` | FirebaseStorage.net, `WebClient` |
| `GoogleApi/UploadFileDrive.cs` | `GoogleApi.UploadFileDrive` | `Upload()`, `UploadBasicImage`, `GetCredentials`, `ListFiles` | OAuth desktop flow; create Drive file; grant recipient `writer`; optional `Files.List` loop; return file id | Google Drive v3 |
| `GoogleApi/SendEmail.cs` | `GoogleApi.SendEmail` | `Send()`, `Base64UrlEncode` | OAuth desktop flow; build raw HTML message; send via Gmail `Users.Messages.Send(msg, "me")` | Gmail v1 |

**Dependency edges (code-level):**

```text
UserEnter        → getDataAccounts, MainWindow
MainWindow       → addData, AddUser, selectDate, SendFileToMaster
addData          → UploadFile
AddUser          → getDataAccounts, PushData
selectDate       → getFiles
SendFileToMaster → UploadFileDrive, SendEmail
PushData         → Account, FireSharp
UploadFile       → Firebase.Storage
getDataAccounts  → Account, FireSharp
getFiles         → getDataAccounts, Firebase.Storage, WebClient
UploadFileDrive  → Google.Apis.Drive.v3, Google.Apis.Auth.OAuth2, FileDataStore
SendEmail        → Google.Apis.Gmail.v1, Google.Apis.Auth.OAuth2, FileDataStore
```

## 3. UI Layout & Interaction Details (verified from XAML)

| Window | Size | Layout / named controls | Notes |
| --- | --- | --- | --- |
| `UserEnter` | 600×300 | 2-row/2-column form; `x:Name="User"`, `x:Name="Pass"` (both `TextBox`), `SignIn` button (`Click="signIn"`) | Password is a visible `TextBox`; style `TextsBox` sets `FlowDirection=RightToLeft` but fields override `FlowDirection="LeftToRight"`. Grid uses `Grid.Column="2"` while only columns 0–1 exist; button uses `Grid.Row="3"` with rows 0–2. |
| `MainWindow` | 800×700 | Row 0 header buttons: `Enter Data`, `Download Data`, `Create New User` (`CreateUserBtn`), `Send To Master` (`SendFileToMasterBtn`); Row 1 logo image `./image/logo_water_luxor.jpg` | Admin-only buttons toggled in constructor (`MainWindow.xaml.cs:29-32`). |
| `addData` | 600×300 | File path `TextBox` (`PathOFExelFile`), `Open File`, `Upload Exel File` (`Click="PushData"`) | Button at `Grid.Row="3"` while rows 0–2 are defined. |
| `AddUser` | 800×400 | `User`, `Pass` `TextBox`es; `CreateNew User` button; `ListAccounts` `ListView` | `Refresh()` populates ListView with `Name + "      " + Password` (plaintext). |
| `selectDate` | 400×220 | `DatePicker` (`datePicker`) and `Download` button | Passes `datePicker.Text` (typically `MM/DD/YYYY` on en-US) into `getFiles.GET`. |
| `SendFileToMaster` | 600×300 | `PathOFExelFile`, `EmailToSend`, `Subject`, `Open File`, `Send File` | Validates non-empty path/email/subject; catch displays `ex.Message`. |

**Shared styles (`App.xaml:6-40`):** button font Arial 20, margin 10, background `#d2dae2`; border corner radius 5; text blocks white/Arial; text boxes RTL by default; list views background `#d2dae2`. Every XAML window uses background `#808e9b`.

## 4. Class Behavior Notes & Code-Quality Quirks

**Authentication (`UserEnter.xaml.cs`)**
- Empty credentials → `MessageBox.Show("Enter Account Details ")`.
- `Admin` match is a literal comparison at line 33 (password redacted here; see audit).
- Lab credentials loop over `Labs/`; if a lab name matches, `getAccountData(item)` is deserialized and `Name`/`Password` compared (lines 44-56). A non-matching or failed lab login produces **no feedback**; an unmatched lab leaves the window open silently. `getDataAccounts.Get()` swallows network exceptions and returns an empty list after showing the connectivity dialog.
- `AccountDetails` has no null guard; `getAccountData` can return a default `Account("", "")` or null after failure.

**Account listing (`getDataAccounts.cs`)**
- `Get()`: reads raw `Labs/` body, strips `"`, `/`, `{`, `}`, `,` via `Replace`, trims, removes the last character (`Remove(len - 1, 1)`), then splits on `:` (lines 30-36). Non-empty JSON objects are required; empty/invalid bodies can throw and be caught as connectivity errors.
- `getAccountData` (lines 42-62) and `GetAccounts` (lines 64-86) instantiate a fresh `FirebaseConfig`/`FirebaseClient` per call (and per lab inside `GetAccounts`), duplicating literal credentials three times across the file.
- Phone/`Thread` blocking: all FireSharp calls are synchronous on UI event threads.

**Upload (`UploadFile.cs`)**
- `File.Open(pathFile, FileMode.Open)` runs **before** the `try` block (line 26), so a missing/invalid path throws to the caller; `addData.PushData` has no `try/catch`.
- Path uses `DateTime.Today.Year` and `DateTime.Today.Month` without zero-padding (e.g., `Lab_North:2026-2.xlsx`).
- Static `int state` guards the `"done"` dialog so it fires once per upload (reset to 0 in constructor). The `ProgressChanged` handler is attached after `PutAsync` starts; the upload task is not awaited; the stream is not disposed; catch is empty.

**Download (`getFiles.cs`)**
- Constructor stores `pathOfNewFiles` but never uses it (always passed `"C:/"` from `selectDate`).
- Date handling: `date.Split('/')` and indexes `arr[2]` (year) and `arr[0]` (month); no bounds/culture validation.
- Admin: fresh `FirebaseStorage` instance per lab inside loop; saves as `Desktop\{lab}.xlsx`; success dialog `"{lab}:{year}-{month} Done"`; catch checks `ex.Message.Contains("404")` → `"{lab} Not Found"`, otherwise `"Check Internet Connection"`; final `"Done"` after loop.
- Non-admin: requests `Reports/{User}.xlsx` (mismatch with upload naming), saves to `$"{docPath}"+$"{User}.xlsx"` (missing `\`), reports `"{User} Not Found"` / connectivity message. The method is `async Task` but `selectDate.Button_Click` does not `await` it; exceptions are observed only by the method's own catches.

**Google Drive (`UploadFileDrive.cs`)**
- Scope `DriveService.Scope.Drive` (full Drive scope); `ApplicationName = "WaterLuxor"`.
- `GetCredentials` opens `./APIDrive.json`, builds path `Path.Combine(Personal, ".credentials/drive-dotnet-quickstart.json")`, and passes that full path to `new FileDataStore(credPath, true)` (FileDataStore treats the value as a folder path, so the token store is created under a directory whose name includes `-quickstart.json`). `.Result` blocks synchronously.
- `Upload()` calls `UploadBasicImage` then loops `ListFiles` while `pageToken != null`; the loop's output is not used by `SendFileToMaster` and `ListFiles` uses `PageSize = 1`, `Q = "mimeType='document/xlsx'"`, `Fields = "nextPageToken, files(name)"`.
- `UploadBasicImage` creates file metadata (`Name = filename`, `MimeType = "document/xlsx"`), uploads via `service.Files.Create(fileMetadata, stream, "document/xlsx").Upload()`, then creates permission `{ EmailAddress = Email, Type = "user", Role = "writer" }` with `SendNotificationEmail = false` and executes it. Returns `request.ResponseBody.Id`.

**Gmail (`SendEmail.cs`)**
- Scope `GmailService.Scope.GmailSend`; `ApplicationName = "WaterLuxor"`; `.Result` blocks.
- Reads `./APIGmail.json`; token path `Path.Combine(Personal, ".credentials/gmail-dotnet-quickstart.json")` passed to `FileDataStore` (same folder-path quirk as Drive).
- Raw message: `To: {Email}\r\nSubject: {Subject}\r\nContent-Type: text/html;charset=utf-8\r\n\r\n<h1>{FileLink}</h1>`; no `MIME-Version`, `Date`, or `Message-ID` headers.
- `Base64UrlEncode`: UTF-8 → Base64 → replace `+` with `-`, `/` with `_`, strip `=`. Sends with `service.Users.Messages.Send(msg, "me").Execute()`.

**XAML / project hygiene**
- `App.xaml` declares `x:Class="water_company_data_transfeer.App"` and `clr-namespace:water_company_data_transfeer` while code-behind namespaces use `WaterCompanySharedFolder`; `MainWindow.xaml`, `UserEnter.xaml`, `AddUser.xaml`, `addData.xaml` also carry the legacy `xmlns:local` value (unused in markup).
- `App.xaml.cs` handler is not assigned to `Application.DispatcherUnhandledException`, so it is dead code.
- `Image1.png` is listed as a `<Resource>` (`csproj:371`) but unreferenced; `APIGmial.json` is tracked but absent from `csproj`; `APIDrive.json`/`APIGmail.json` are `<None>` items (`csproj:340-341`).
- Signing: `ManifestCertificateThumbprint` (`csproj:55`), `ManifestKeyFile` (`csproj:58`), `SignManifests=true`, `GenerateManifests=true`; `*.pfx` is ignored and not tracked.
- `.vs/WaterCompanySharedFolder/FileContentIndex/*.vsidx` and `read.lock` are tracked; `.gitignore` has no `.vs/` entry.
- `WaterCompanySharedFolder.csproj` includes many legacy BCL package references alongside Firebase/Google packages (`packages.config`); NuGet restore is mandatory.

## 5. Security Surface (summary — full audit in `docs/PRE_PUBLISH_AUDIT.md`)

- Commit-time secrets: 3 identical Google OAuth `installed` client JSON files; Firebase `AuthToken` (4 copies) and DB URL (4 copies); Storage bucket (3 copies); hardcoded `Admin` password.
- Plaintext lab passwords persisted to RTDB and rendered in `AddUser`; password input shown in a plain `TextBox`.
- No authorization on Firebase calls beyond the embedded database secret; no token/rule scoping in code.
- Local OAuth token cache and downloaded workbooks live in user profile folders (`Documents\.credentials`, `Desktop`); no application-level encryption.
- Client codename `WaterLuxor` and legacy namespace are visible in public-facing assets and project metadata.
