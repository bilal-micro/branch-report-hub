# Flows & Data Deep Dive

> Companion to [`../PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md) and [`01_architecture_and_modules.md`](01_architecture_and_modules.md). Symbols verified at `1f6b653`; secrets and endpoints are sanitized.

## 1. Data Contracts & Storage Keys

### Firebase Realtime Database (FireSharp)

| Path | Payload | Written by | Read by |
| --- | --- | --- | --- |
| `Accounts/{Name}` | `{ "Name": "Lab_North", "Password": "<plaintext>" }` (serialized `Account` DTO) | `PushData.Upload()` — `client.Set("Accounts/" + account.Name, account)` (`PushData.cs:34`) | `getDataAccounts.getAccountData(lab)` / `GetAccounts(labs)` via `result.ResultAs<Account>()` (`getDataAccounts.cs:56,80`) |
| `Labs/{Name}` | empty string `""` | `PushData.Upload()` — `client.Set("Labs/" + account.Name, "")` (`PushData.cs:35`) | `getDataAccounts.Get()` via `client.Get("Labs/")` (`getDataAccounts.cs:30`) |

`getDataAccounts.Get()` does **not** deserialize JSON; it transforms the raw body string: replaces `"`, `/`, `{`, `}`, `,` with spaces, trims, removes the last character, then `Split(':')` (`getDataAccounts.cs:31-36`). Example sanitized shape from Firebase (`{"Lab_North":"","Lab_South":""}`) yields the lab-name list after parsing; malformed/empty bodies throw inside `try` and surface `"Check Your Internt Connection ...."`.

### Firebase Storage (FirebaseStorage.net)

| Producer / consumer | Path expression | Example |
| --- | --- | --- |
| Upload (`UploadFile.cs:37-38`) | `Child("Reports").Child(LabLocation + $":{DateTime.Today.Year}-{DateTime.Today.Month}" + ".xlsx")` | `Reports/Lab_North:2026-12.xlsx` (month may be unpadded, e.g., `2026-2`) |
| Admin download (`getFiles.cs:34`) | `Reports/{LabItem.Trim()}:{arr[2]}-{arr[0]}.xlsx` where `date.Split('/')` → `arr[0]=month`, `arr[2]=year` | `Reports/Lab_North:2026-12.xlsx` for `"12/27/2026"` |
| Lab download (`getFiles.cs:60`) | `Reports/{User}.xlsx` | `Reports/Lab_North.xlsx` — **does not match upload key format** |

Bucket name is currently a literal in `UploadFile.cs:32` and `getFiles.cs:33,59` (redacted).

### Local filesystem

| Path | Producer | Notes |
| --- | --- | --- |
| `{Environment.SpecialFolder.Desktop}\{LabItem.Trim()}.xlsx` | `getFiles.GET` admin (`getFiles.cs:37`) | Includes explicit `@"\"` separator |
| `{Environment.SpecialFolder.Desktop}{User}.xlsx` | `getFiles.GET` non-admin (`getFiles.cs:63`) | Missing `\` separator — concatenated onto the folder path |
| `{Environment.SpecialFolder.Personal}\.credentials\drive-dotnet-quickstart.json` | `UploadFileDrive.GetCredentials` (`UploadFileDrive.cs:101-110`) | Passed to `new FileDataStore(path, true)`; contains the filename segment inside the folder path |
| `{Environment.SpecialFolder.Personal}\.credentials\gmail-dotnet-quickstart.json` | `SendEmail.Send` (`SendEmail.cs:31-33`) | Same `FileDataStore` path quirk |
| `./APIDrive.json`, `./APIGmail.json` | Read at runtime (`UploadFileDrive.cs:99`, `SendEmail.cs:29`) | Relative to process working directory; committed in repo (see audit) |
| Local `.xlsx` picked by user | `addData.OpenFileDialog` / `SendFileToMaster.OpenFileDialog` | Passed to upload / Drive upload |

### Sanitized example workbooks / payloads used in showcase

- Uploaded workbook path: `C:\Reports\Lab_North_2026-12.xlsx`
- Storage key: `Reports/Lab_North:2026-12.xlsx`
- Drive link built by `SendFileToMaster`: `https://drive.google.com/file/d/<fileId>/view`
- Email body: `<h1>https://drive.google.com/file/d/<fileId>/view</h1>` with `Content-Type: text/html;charset=utf-8`

## 2. Runtime Flow Traces

### Flow 1 — App launch, sign-in, role gating

1. `App.xaml` sets `StartupUri="UserEnter.xaml"` (`App.xaml:5`) and loads application resources (styles).
2. `UserEnter.signIn` (`UserEnter.xaml.cs:29-63`) checks `User.Text.Trim() != "" && Pass.Text.Trim() != ""`; otherwise shows `"Enter Account Details "`.
3. **Admin branch:** if trimmed username is `"Admin"` and trimmed password matches the literal at `UserEnter.xaml.cs:33` (redacted), it constructs `new MainWindow("Admin")`, shows it, and closes `UserEnter`.
4. **Lab branch:** constructs `getDataAccounts`, calls `Get()` → `List<string> LabsName`; for each `item` whose trimmed value equals the entered username, calls `getAccountData(item)` → deserialized `Account`; if `AccountDetails.Name == username && AccountDetails.Password == password`, opens `MainWindow(AccountDetails.Name)` and closes `UserEnter`. If no match, **no messagebox** is shown.
5. `MainWindow(string User)` (`MainWindow.xaml.cs:25-33`) stores `User`; if `User != "Admin"`, sets `CreateUserBtn.Visibility = Collapsed` and `SendFileToMasterBtn.Visibility = Collapsed`, otherwise `Visible`.
6. Navigation handlers: `enterData` → `new addData(User)`; `CreateUser` → `new AddUser()`; `Download` → `new selectDate(User)`; `SendFile` → `new SendFileToMaster()` (`MainWindow.xaml.cs:35-58`).

Call chain: `App.xaml::StartupUri` → `UserEnter.xaml.cs::signIn` → `Download/getDataAccounts.cs::Get` / `::getAccountData` → `MainWindow.xaml.cs::MainWindow(string)`.

### Flow 2 — Account provisioning (Admin only)

1. `MainWindow.CreateUser` opens `AddUser` (`MainWindow.xaml.cs:42-46`). The button is collapsed for lab users, but `AddUser` itself has no role check.
2. `AddUser` constructor calls `Refresh()` (`AddUser.xaml.cs:24-28`):
   - `getDataAccounts.Get()` → lab names list.
   - `getDataAccounts.GetAccounts(labs)` → for each lab, creates a `FirebaseClient` and reads `Accounts/{lab}` into `Account`. `catch` is empty (`AddUser.xaml.cs:29-44`).
   - Builds `List<string>` of `account.Name + "      " + account.Password` and assigns to `ListAccounts.ItemsSource` (plaintext passwords visible).
3. `AddUser.CreateNew` validates non-empty `User`/`Pass`; constructs `new PushData(User.Text, Pass.Text).Upload()`; then `Refresh()` (`AddUser.xaml.cs:45-57`).
4. `PushData.Upload` (`PushData.cs:21-39`): creates `FirebaseConfig` from literal auth/db values, creates `Account(user, pass)`, `client.Set("Accounts/"+account.Name, account)`, `client.Set("Labs/"+account.Name, "")`. Any exception in the `try` shows `"Check Your Internt Connection ...."` (typo in source).
5. `AddUser.CreateNew` returns `"Enter Data"` if either field is empty.

### Flow 3 — Monthly report upload (Lab or Admin)

1. `MainWindow.enterData` → `new addData(User)` (`MainWindow.xaml.cs:35-39`, `addData.xaml.cs:13-18`).
2. `addData.OpenFileDialog` shows `Microsoft.Win32.OpenFileDialog` and writes selected filename to `PathOFExelFile.Text` (`addData.xaml.cs:26-31`).
3. `addData.PushData` → `new UploadFile(PathOFExelFile.Text, User).Upload()` (`addData.xaml.cs:20-24`).
4. `UploadFile` constructor resets static `state = 0`, stores `pathFile` and `LabLocation` (`UploadFile.cs:14-22`).
5. `Upload()` (`UploadFile.cs:23-59`):
   - Creates `CancellationTokenSource`.
   - `File.Open(pathFile, FileMode.Open)` — **outside** `try`; missing file throws unhandled into the UI event handler (no unhandled handler wired).
   - Reads `DateTime.Today.Year` / `.Month`; builds `FirebaseStorage(bucket, new FirebaseStorageOptions { ThrowOnCancel = true }).Child("Reports").Child(LabLocation + $":{year}-{Month}" + ".xlsx").PutAsync(stream, cancellation.Token)`.
   - Subscribes `task.Progress.ProgressChanged`: when `e.Percentage == 100` and static `state == 0`, sets `state = 1` and shows `MessageBox.Show("done")`.
   - Empty `catch {}` swallows other exceptions; task is not awaited, stream not disposed.

### Flow 4 — Admin batch download

1. `MainWindow.Download` → `new selectDate(User)` (`MainWindow.xaml.cs:48-53`).
2. `selectDate.Button_Click` builds `new WaterCompanySharedFolder.Download.getFiles("C:/")` and calls `getFiles.GET(User, datePicker.Text)` **without `await`** (`selectDate.xaml.cs:29-33`). The `"C:/"` argument is stored as `pathOfNewFiles` and never read (`getFiles.cs:14-18`).
3. In `getFiles.GET` (`getFiles.cs:20-54`), `date.Split('/')` gives `arr[0]=month`, `arr[1]=day`, `arr[2]=year` (expects `MM/DD/YYYY`). `docPath = Environment.GetFolderPath(Environment.SpecialFolder.Desktop)`.
4. For `User == "Admin"`:
   - `getDataAccounts.Get()` returns the lab list (synchronously on the UI thread).
   - For each `LabItem` in `Labs`:
     - `new FirebaseStorage(bucket).Child($"Reports/{LabItem.Trim()}:{arr[2]}-{arr[0]}.xlsx")`.
     - `await starsRef.GetDownloadUrlAsync()`.
     - `new WebClient()` then `await webClient.DownloadFileTaskAsync(link, $"{docPath}" + @"\" + $"{LabItem.Trim()}.xlsx")`.
     - Success: `MessageBox.Show($"{LabItem}:{arr[2]}-{arr[0]} Done")`.
     - Exception: if `ex.Message.Contains("404")` → `MessageBox.Show($"{LabItem} Not Found")`; else → `MessageBox.Show("Check Internet Connection")`. Loop continues to next lab.
   - After loop: `MessageBox.Show("Done")`.
5. Modal `MessageBox` calls pause the loop until dismissed, so batch progress requires user interaction per lab.

```text
selectDate.Button_Click
  └─ getFiles.GET("Admin", "12/27/2026")
       ├─ getDataAccounts.Get() ──► RTDB GET Labs/
       └─ foreach LabItem:
            ├─ FirebaseStorage.Child("Reports/{Lab}:{year}-{month}.xlsx").GetDownloadUrlAsync()
            ├─ WebClient.DownloadFileTaskAsync(link, Desktop\{Lab}.xlsx)
            └─ try/catch: success dialog | "404" → "{Lab} Not Found" | else → "Check Internet Connection"
       └─ MessageBox "Done"
```

### Flow 5 — Lab download (non-admin branch)

1. Same entry (`selectDate.Button_Click` → `getFiles.GET(User, date)`).
2. `User != "Admin"` branch (`getFiles.cs:55-77`):
   - `new FirebaseStorage(bucket).Child($"Reports/{User}.xlsx")`.
   - `await starsRef.GetDownloadUrlAsync()`; `await new WebClient().DownloadFileTaskAsync(link, $"{docPath}" + $"{User}.xlsx")`.
   - Success `"Done"`; exceptions: `"404"` → `"{User} Not Found"`, else `"Check Internet Connection"`.
3. Because upload stores `Reports/{Lab}:{year}-{month}.xlsx`, the lab branch will normally get `404` unless a manually named `Reports/{User}.xlsx` object exists. The save path also concatenates without `\` (e.g., `C:\Users\<user>\DesktopLab_North.xlsx`).

### Flow 6 — Master distribution (Drive v3 + Gmail v1)

1. `MainWindow.SendFile` opens `SendFileToMaster` (`MainWindow.xaml.cs:54-58`); button hidden for lab users.
2. `SendFileToMaster.SendEmail` (`SendFileToMaster.xaml.cs:27-51`):
   - Validates trimmed `PathOFExelFile.Text`, `EmailToSend.Text`, `Subject.Text` non-empty; else `"Enter Data"`.
   - `new UploadFileDrive(path, email).Upload()` → `idFile`.
   - Builds `LinkFile = $"https://drive.google.com/file/d/{idFile}/view"`.
   - `new WaterCompanySharedFolder.GoogleApi.SendEmail(email, subject, LinkFile).Send()`.
   - Success: `"Done"`. Any exception in `try` shows `ex.Message`.

**Drive (`UploadFileDrive.cs`)**
1. `Upload()` calls `GetCredentials()`:
   - Opens `./APIDrive.json` (`FileMode.Open`, read).
   - `credPath = Path.Combine(Environment.GetFolderPath(SpecialFolder.Personal), ".credentials/drive-dotnet-quickstart.json")`.
   - `GoogleWebAuthorizationBroker.AuthorizeAsync(GoogleClientSecrets.Load(stream).Secrets, { DriveService.Scope.Drive }, "user", CancellationToken.None, new FileDataStore(credPath, true)).Result`.
2. Builds `DriveService` with credential + `ApplicationName = "WaterLuxor"`.
3. `UploadBasicImage(path, service)`:
   - Metadata: `Name = Path.GetFileName(path)`, `MimeType = "document/xlsx"`.
   - `service.Files.Create(fileMetadata, stream, "document/xlsx")`, `request.Fields = "id"`, `request.Upload()`, `file = request.ResponseBody`.
   - Creates `Permission { EmailAddress = Email, Type = "user", Role = "writer" }`; `service.Permissions.Create(newPermission, file.Id)`; `SendNotificationEmail = false`; `.Execute()`.
   - Returns `request.ResponseBody.Id`.
4. `Upload()` then runs `do { ListFiles(service, ref pageToken); } while (pageToken != null)`:
   - `Files.List()` with `PageSize = 1`, `Fields = "nextPageToken, files(name)"`, `PageToken = pageToken`, `Q = "mimeType='document/xlsx'"`.
   - If files returned, updates `pageToken = request.NextPageToken`; otherwise shows `"No File Found"`. Result is not consumed by the caller.
5. Returns `id`.

**Gmail (`SendEmail.cs`)**
1. `Send()` opens `./APIGmail.json`; `path = Path.Combine(Personal, ".credentials/gmail-dotnet-quickstart.json")`; authorizes with `{ GmailService.Scope.GmailSend }`, user `"user"`, `FileDataStore(path, true)`.
2. Builds raw message (`SendEmail.cs:36`): `To: {Email}\r\nSubject: {Subject}\r\nContent-Type: text/html;charset=utf-8\r\n\r\n<h1>{FileLink}</h1>`.
3. `GmailService` with `ApplicationName = "WaterLuxor"`; `Message { Raw = Base64UrlEncode(message) }`; `service.Users.Messages.Send(msg, "me").Execute()`.
4. `Base64UrlEncode`: UTF-8 bytes → `Convert.ToBase64String` → replace `+`→`-`, `/`→`_`, remove `=`.

```text
MainWindow.SendFile → SendFileToMaster.SendEmail
  ├─ validation (path, email, subject) ──► else "Enter Data"
  ├─ UploadFileDrive.Upload()
  │    ├─ GetCredentials(): ./APIDrive.json → FileDataStore token → Drive scope
  │    ├─ Files.Create("document/xlsx") + Upload()
  │    ├─ Permissions.Create(user, writer, SendNotificationEmail=false)
  │    ├─ ListFiles loop (unused by caller)
  │    └─ return fileId
  ├─ link = https://drive.google.com/file/d/{fileId}/view
  ├─ SendEmail.Send()
  │    ├─ OAuth: ./APIGmail.json → FileDataStore token → GmailSend scope
  │    ├─ raw To/Subject/HTML body → Base64UrlEncode
  │    └─ Users.Messages.Send(msg, "me").Execute()
  └─ MessageBox "Done"  (catch → MessageBox ex.Message)
```

## 3. Error Handling & Message Matrix

| Condition | Location | User-visible outcome |
| --- | --- | --- |
| Empty username/password on sign-in | `UserEnter.xaml.cs:59-62` | `"Enter Account Details "` |
| Non-matching lab credentials | `UserEnter.xaml.cs:44-56` | No message; window stays open |
| RTDB connectivity failure | `getDataAccounts.cs:38,59,84`; `PushData.cs:37` | `"Check Your Internt Connection ...."` |
| Invalid account input | `AddUser.xaml.cs:53-56` | `"Enter Data"` |
| Upload completes | `UploadFile.cs:41-51` | `"done"` (once per instance) |
| Upload failure / bad file path | `UploadFile.cs:26,54-57` | Missing-path throw escapes; other errors silently swallowed |
| Admin download missing object | `getFiles.cs:43-46` | `"{LabItem} Not Found"` |
| Admin download other error | `getFiles.cs:47-50` | `"Check Internet Connection"` (continues loop) |
| Admin batch finished | `getFiles.cs:53` | `"Done"` |
| Lab download missing object | `getFiles.cs:68-71` | `"{User} Not Found"` |
| Lab download other error | `getFiles.cs:72-75` | `"Check Internet Connection"` |
| Drive list empty | `UploadFileDrive.cs:60-63` | `"No File Found"` |
| SendFileToMaster missing fields | `SendFileToMaster.xaml.cs:40-43` | `"Enter Data"` |
| SendFileToMaster exception | `SendFileToMaster.xaml.cs:45-48` | `ex.Message` (e.g., OAuth/Drive/Gmail error) |
| SendFileToMaster success | `SendFileToMaster.xaml.cs:38` | `"Done"` |

## 4. State & Lifecycle Notes

- **Session state:** only the `User` string is carried between windows (`MainWindow.User` → `addData.User` / `selectDate.User`). No session token, logout, or concurrency lock.
- **Upload progress:** `UploadFile` uses a static `int state` (0 → 1) shared process-wide and reset in each constructor; there is no progress UI, only the one-shot completion dialog.
- **Download loop:** sequential per-lab, blocking on each `MessageBox`; `404` and generic failures are isolated per iteration; `"Done"` is shown even when some or all labs failed.
- **OAuth token lifecycle:** `FileDataStore` persists tokens under `Documents\.credentials\` (path includes `-quickstart.json`). `GoogleWebAuthorizationBroker.AuthorizeAsync(...).Result` blocks until consent/token retrieval finishes; no refresh handling outside the Google client library.
- **No offline queue / retry:** failures surface as message boxes; there is no retry, queue, logging, or telemetry.
- **Security-relevant state:** accounts and passwords are plaintext in RTDB; admin literal lives in code; OAuth client JSON files and Firebase secret are committed (see `docs/PRE_PUBLISH_AUDIT.md`).

## 5. Showcase Fidelity Mapping

| Showcase element (`showcase/demo.html`, `FlowSimulator.tsx`) | Source evidence |
| --- | --- |
| 8 node topology (`UserEnter`, `MainWindow`, `addData + UploadFile`, `AddUser + PushData`, `Firebase RTDB & Storage`, `UploadFileDrive`, `selectDate + getFiles`, `SendEmail`) | File/class inventory in §2 of `01_architecture_and_modules.md` |
| Standard flow (lab login → role collapse → upload → admin download → Drive + Gmail) | Flows 1, 3, 4, 6 above |
| Batch sync scenario (`Labs/` enumerate + 4 sequential lab downloads) | `getFiles.cs:24-54`, `getDataAccounts.cs:17-40` |
| Error scenario (`404` → `"Lab_East Not Found"`, network → `"Check Internet Connection"`, continues to `"Done"`, lab path mismatch warning) | `getFiles.cs:41-53,55-77` |
| Log tags and messages | Exact method names and dialog strings from source (sanitized placeholder IDs/credentials) |
