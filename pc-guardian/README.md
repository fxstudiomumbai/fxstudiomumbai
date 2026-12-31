# PC Guardian

Explore disk usage, compare duplicate files and review background processes from a local dashboard. The interface uses React and TypeScript. A Python agent supplies live data on the same computer.

[Download the demo dashboard](https://github.com/fxstudiomumbai/fxstudiomumbai/raw/refs/heads/main/pc-guardian/PC-Guardian.html) · [Python agent](backend/pc_guardian.py) · [Safety tests](backend/test_guardian.py)

## Try it with simulated data

Open the downloaded HTML in a modern browser. Demo mode uses simulated data and cannot manage your computer. Try a file scan and compare the largest folders. The dashboard can save preferences, including your last scan path, and activity totals in browser storage.

## Connect locally

Download the project folder or clone this repository. Run the following from the repository root as a regular user with Python 3.12 or newer. A virtual environment is recommended.

```sh
cd pc-guardian
python -m pip install psutil Send2Trash
python backend/pc_guardian.py
```

Keep `PC-Guardian.html` in the project folder above `backend/`. Open **http://127.0.0.1:8765/** after the agent starts successfully. In **Settings & Agent**, enter the session token shown in your terminal and select **Connect**. Never share the token or terminal screenshots. Stop the agent with Ctrl+C to invalidate the token. Disconnect clears the dashboard field but does not stop the agent.

The default agent is read-only. Scan a small home subfolder such as `~/Downloads` first. Large scans can take time. Duplicate detection uses size and SHA-256 hashes and has a time budget. Review files yourself before making changes.

## Optional changes

Back up important files first. Restart with `python backend/pc_guardian.py --allow-changes`, connect using the new token and switch off dry-run in Settings. Review **each terminal prompt**, including all paths or process names. Enter the displayed code to approve or press Enter to cancel. A pending change waits for terminal input.

- Only regular, single-link files under your home directory can be moved to Trash. Without Send2Trash, the operation fails. Trashing files may leave disk usage unchanged until you empty the Trash separately.
- Browser cleanup targets up to 100 cache files older than seven days from supported default Chrome, Edge or Chromium profiles. Close browsers before cleanup.
- Closing processes can lose unsaved work. The agent checks process ownership and protects selected system processes. Windows startup entries are view-only. Elevated system maintenance and permanent cleanup are unavailable in live mode.

## Security and testing

Use on a trusted personal computer. Never expose the agent through a proxy, tunnel or shared network. A session token grants access to sensitive local metadata. Avoid scanning folders that untrusted software can modify during a scan. Path checks cannot guarantee protection against simultaneous filesystem changes.

The agent serves the bundled dashboard directly. Development servers and downloaded HTML run in demo mode. For development use Node.js 22.12+ and npm from this folder.

```sh
npm ci
npm run dev
```

Run `npm run build` and copy `dist/index.html` to `PC-Guardian.html` after changes. Restart the agent to reload the bundle. Run `npm audit`, `npx tsc --noEmit` and `python -m unittest discover -s backend` before publishing.

Tests cover authorization, path restrictions, confirmation and simulated process and Trash operations. Live Windows maintenance has not been validated. Report problems with OS and version details, omitting credentials, personal paths and process details.
