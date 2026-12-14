# Starter

One window for your dev projects on Windows. Add your project folders, then start and stop their servers with buttons, watch their terminals, and open Claude, Grok or another AI CLI in the right folder.

> I built this for my own daily work, and it works the way I like. Similar tools exist; if this one suits you too, enjoy it.

![A project's buttons, grouped into detected commands, custom commands, AI terminals and prompts](docs/screenshots/buttons.png)

## What it does

- **Finds your commands.** Adding a folder creates buttons for what it recognises: Node, Python, Docker Compose, Flutter, Rust, Go, .NET, Laravel, Rails, Deno and Spring Boot, including install commands such as `npm install`.
- **Runs them in real terminals.** Several at once, each in its own tab, with output search and an **Open in browser** button when a local address is printed.
- **Stops them.** Stopping a button ends the processes it started (see the limits below).
- **Shows CPU and memory** for each running command and project.
- **Keeps running in the tray** when you close the window.
- **Opens AI CLIs** (Claude, Grok or your own) in the project folder.
- **Stores your prompts**, with a visual and a markdown editor, per project or in a shared library.
- **Lets you arrange things your way:** custom buttons, button colours, project icons and foldable sidebar sections.

![Two servers running, with terminal output and memory use](docs/screenshots/terminal.png)

![The prompt editor](docs/screenshots/prompt.png)

![The home screen, listing everything that is running](docs/screenshots/home.png)

## What it does not do

Please read this before installing or reporting a problem.

- **Windows only.** No macOS or Linux version. It needs 64-bit (Intel or AMD) Windows 10, version 1809 or later, or Windows 11.
- **It does not include any tools.** You install Node, Python, Docker, Claude, Grok and so on yourself. AI CLIs need your own account and any subscription they require.
- **It is not an AI.** It opens other companies' command-line tools. What they do, what they cost and what they send over the internet is between you and them.
- **It is not a code editor or a git client.**
- **Detection is a best guess.** A button may be missing or wrong for your project. Edit it, or add your own with **+**.
- **Nothing is restored after quitting.** Quitting from the tray stops everything. Running commands and terminal output are not saved, and Starter does not start with Windows.
- **No automatic updates.** Download new versions from the Releases page.
- **No sync or backup.** Projects and prompts stay on your PC.
- **Stopping has limits.** Docker containers, Windows services and programs that detach themselves can keep running. Containers are also not counted in the CPU and memory figures.
- **No encryption.** Prompts and the environment variables you enter are saved as plain text, so do not put passwords or API keys in them.
- **No safety checks.** A button runs its command with your user rights. Only add and run projects you trust.

## Known limitations

- **Send** works only when the CLI is running and accepts pasted text. If it does not, use **Copy**.

## Install

1. Download `Starter Setup <version>.exe` from the **Releases** page of this repository.
2. Run it. The installer is not code-signed, so Windows may show "Windows protected your PC": choose **More info**, then **Run anyway**.
3. Click **+** and pick a project folder.

To use Claude, Grok or another CLI, install it, sign in, and check that it runs in a new Command Prompt. If Starter says it is not found, quit Starter from the tray icon and open it again.

## Using it

- **+** in the rail adds a folder. Commands are detected from it, including `web/`, `api/` and workspace subfolders. For a project added earlier, right-click it and choose **Scan folder again**.
- **Right-click a project** to edit its name and icon, open it in Explorer or remove it. Drag to reorder. Ctrl+1 to Ctrl+9 switches.
- **Custom** (+) adds your own button, with an optional subfolder and environment variables.
- **AI terminals** (+) adds your own CLI next to Claude and Grok. It is available in every project.
- The **⋯** on a button, or a right-click, edits it and sets its colour.
- Click a sidebar heading to fold it. Running and open items stay visible.
- Terminals are real, so you can press keys (Expo's `a`, `r`, …). Ctrl+C copies selected text, otherwise it interrupts.

### Prompts

Each project has its own prompts in the sidebar; the page icon in the rail holds a shared library. **Copy** a prompt, or **Send** it to an AI CLI. Send puts it in the CLI's input box and you press Enter.

XML tags, `{{variables}}` and `snake_case` are copied as typed. Editing in Visual mode tidies the markdown (for example `*` bullets become `-`); Markdown mode never changes what you type. Prompt tabs stay open until you close them.

## Your data

Starter has no accounts, telemetry or update checks. Settings and prompts are saved in `%APPDATA%\starter\starter.json`. Uninstalling leaves that file in place; delete the `starter` folder to remove it.

## Build from source

```
npm install
npx install-electron # downloads the Electron binary
npm run dev          # development, with hot reload
npm run dist         # builds release\Starter Setup <version>.exe
```

If the Electron download fails (`fetch failed`), download `electron-v<version>-win32-x64.zip` from the Electron releases page, unzip it into `node_modules\electron\dist`, and write `electron.exe` into `node_modules\electron\path.txt` with no newline.

| Path | What it does |
|---|---|
| `src/main/detect.ts` | Which commands and icon a folder has. Add new frameworks here. |
| `src/main/sessions.ts` | Starting, killing and logging processes |
| `src/main/metrics.ts`, `tree.ts` | CPU and memory per process tree |
| `src/renderer/src` | The interface |
| `src/renderer/src/prompts` | The prompt editor and its markdown rules |

`npm test` and `npm run typecheck` check it.

## Licence

Starter is free software under the [GNU General Public License v3.0](LICENSE). You may use, change and share it; versions you distribute must stay under the same licence and include their source code. **It comes with no warranty**, and you use it at your own risk.

Starter is an independent project, not affiliated with or endorsed by Anthropic, xAI or Discord. Their names belong to them.
