# dsh-plugin-bulk-upgrade

Adds a **Bulk update** tab to the DSH Web GUI's Plugins page: check every registry-installed plugin for a newer version in one go, then upgrade them all with a single click.

The built-in **Refresh** button only *checks*; once it reports updates you still have to open each plugin's page, click **Update**, and confirm. This plugin puts checking, selecting, upgrading, and the results on one screen.

## What it does

1. On open, lists every plugin installed from a registry (`update: 'registry'`); each row starts as **Waiting**.
2. Then checks them one at a time: the row being checked reads **Checking…** and settles into **Updatable → 1.2.0**, **Up to date**, **Blocked: needs a newer DSH**, or **Check failed: reason**. The rule is exactly the page's own: the target must declare a bundle, accept the running DSH version, be neither deprecated nor a prerelease; the newest match wins.
3. Updatable rows carry a checkbox and are selected by default; up-to-date and blocked rows stay in the list for comparison — the tab never claims everything is current while a newer version exists.
4. **Update all** upgrades the selected plugins one after another; each row becomes updating, updated, updated-after-restart, the failure reason, or not-running with a reason.
5. The header always shows progress or a result summary, such as `Checked 20:43 · 2 updatable · 12 up to date · 2 blocked`.
6. When a batch ends it leaves one **closing notice**: which plugins only take effect after DSH restarts, with the Host's own reason (profile without HMR, changes reaching Host modules, packages resolving elsewhere…), and which ones installed but are **not running** (overridden by a higher-priority layer, activation failure). No need to scan the rows yourself.

The upgrade itself goes through the same Host call the Plugins page uses (`pluginManager.updateBundle`), so behaviour matches: the installed version is removed, the target installed, a failed install rolls back to the previous version, and a change that needs a restart says so.

## Install

Use **Add plugin** on the Plugins page with the absolute path of this directory, or:

```
dsh plugin add <absolute path to this directory>
```

Reload the page and the Plugins page gains a **Bulk update** tab.

## Uninstall

```
dsh plugin remove dsh-plugin-bulk-upgrade
```

or remove `dsh-plugin-bulk-upgrade` from **Installed** on the Plugins page.

## Limits

- Registry installs only (`update: 'registry'`). Bundles installed from Git (`update: 'git'`) are not handled here; use their detail page.
- Versions are checked one package at a time, so a large profile takes a while; the progress line shows `Checking N/M`.
- One failing plugin does not stop the batch.
- Whether an update needs a restart is decided by the Host; this tab only relays it: one sentence when the whole batch is merely "no HMR", otherwise each plugin with its reason.
- The notice lives in `sessionStorage` (valid for 15 minutes), so it survives this plugin being replaced by its own batch update and remounting with fresh state; **Check for updates** clears it. The trade-off: this plugin updates last, so its own outcome never makes it into the notice.

## Layout

| File | Purpose |
| --- | --- |
| `package.json` | Declares the bundle patch and the browser module (`dsh.bundle.patch`, `dsh.client`) |
| `cordis.patch.yml` | Inserts one plugin row into the profile |
| `lib/index.js` | Host half: empty, this plugin only contributes UI |
| `lib/client.js` | Browser half: registers the **Bulk update** tab |
| `test/render.test.mjs` | Runs the check/update/render logic in Node against a minimal React stub |

The host half adds no service, route, or tool. Everything comes from the `pluginManager` Remote the Plugins page already uses: `listBundles`, `listVersions`, `updateBundle`.
