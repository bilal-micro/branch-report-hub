# Excalidraw Flow Suite — BranchReportHub

Four focused [Excalidraw](https://excalidraw.com) v2 diagrams (`type: "excalidraw"`, `version: 2`) document the verified runtime architecture of the WPF desktop client. Every node, arrow, label, and decision is grounded in source at commit `1f6b653`; secrets and live endpoints are redacted.

## How to Open

- **Browser:** go to [excalidraw.com](https://excalidraw.com) → menu → **Open** → choose a `.excalidraw` file (or drag-and-drop it onto the canvas).
- **VS Code:** install the **Excalidraw** extension (`.excalidraw` files open directly), then open any file in this folder.
- **Editing notes:** node labels are bound text inside shapes and arrows are bound to their source/target shapes, so moving a box keeps its labels and connectors attached. The palette is consistent across all four diagrams: blue = WPF client, green = entry/launch, violet = service/core logic, orange = Firebase/storage/local data, gray = external/Google, pink = decision.

## Diagram Index

| # | File | Purpose | Primary source files & symbols |
| --- | --- | --- | --- |
| 1 | [`01_system_architecture.excalidraw`](01_system_architecture.excalidraw) | High-level topology: WPF windows, core logic classes, Firebase RTDB + Storage, local Desktop/OAuth cache, Google Drive v3 + Gmail v1 | `UserEnter.xaml.cs`, `MainWindow.xaml.cs`, `addData.xaml.cs`, `AddUser.xaml.cs`, `selectDate.xaml.cs`, `SendFileToMaster.xaml.cs`, `PushData/PushData.cs`, `PushData/UploadFile.cs`, `Download/getDataAccounts.cs`, `Download/getFiles.cs`, `GoogleApi/UploadFileDrive.cs`, `GoogleApi/SendEmail.cs` |
| 2 | [`02_auth_and_account_flow.excalidraw`](02_auth_and_account_flow.excalidraw) | Authentication and provisioning: empty-field guard, hardcoded `Admin` branch, `Labs/` → `Accounts/{lab}` lookup, `MainWindow` role gating, `AddUser` / `PushData` account creation | `UserEnter.xaml.cs::signIn`, `Download/getDataAccounts.cs::Get/getAccountData/GetAccounts`, `MainWindow.xaml.cs::MainWindow(string)`, `AddUser.xaml.cs::Refresh/CreateNew`, `PushData/PushData.cs::Upload`, `PushData/Account.cs` |
| 3 | [`03_report_upload_download_flow.excalidraw`](03_report_upload_download_flow.excalidraw) | Monthly upload (`UploadFile.Upload` → `Reports/{Lab}:{year}-{month}.xlsx` + `ProgressChanged`) and downloads: `Admin` batch loop with `404` vs network error branches, plus the non-admin `Reports/{labName}:{year}-{month}.xlsx` download (diagram predates the path fix) | `addData.xaml.cs::PushData`, `PushData/UploadFile.cs::Upload`, `selectDate.xaml.cs::Button_Click`, `Download/getFiles.cs::GET`, `Download/getDataAccounts.cs::Get` |
| 4 | [`04_master_drive_gmail_flow.excalidraw`](04_master_drive_gmail_flow.excalidraw) | Admin-only master distribution: input validation, Drive v3 OAuth + `Files.Create` + `Permissions.Create(writer)` + `Files.List` loop, Drive link construction, Gmail v1 raw Base64Url send, success/error dialogs | `MainWindow.xaml.cs::SendFile`, `SendFileToMaster.xaml.cs::SendEmail`, `GoogleApi/UploadFileDrive.cs::Upload/UploadBasicImage/GetCredentials/ListFiles`, `GoogleApi/SendEmail.cs::Send/Base64UrlEncode` |

## Reading Order

1. **01** gives the component map and which source file owns each box.
2. **02** explains who can reach each window and how accounts are stored.
3. **03** covers the core lab → HQ report exchange data path and error behavior.
4. **04** covers the HQ → external recipient publishing path via Google Workspace.

## Validation

All four files were checked with a schema and referential-integrity script:

- valid JSON; top-level `type = "excalidraw"`, `version = 2`, non-empty `elements`, `appState`, `files`
- all required base fields present on every element; element IDs unique
- every bound text's `containerId` resolves to a shape whose `boundElements` includes that text
- every arrow's `startBinding.elementId` / `endBinding.elementId` resolves to a shape whose `boundElements` includes that arrow (no dangling IDs)
- layout checks: no overlapping shape boxes; arrow labels and paths do not collide with unrelated shapes

## Related Docs

- [`../PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md) — master context pack index
- [`../context/01_architecture_and_modules.md`](../context/01_architecture_and_modules.md) — symbol inventory and quirks
- [`../context/02_flows_and_data.md`](../context/02_flows_and_data.md) — data contracts and detailed call traces
- [`../PRE_PUBLISH_AUDIT.md`](../PRE_PUBLISH_AUDIT.md) — pre-publish security checklist
