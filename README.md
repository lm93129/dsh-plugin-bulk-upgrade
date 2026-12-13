# dsh-plugin-bulk-upgrade

Adds a **Bulk update** tab to the DSH Web GUI's Plugins page: check every registry-installed plugin for a newer version in one go, then upgrade them all with a single click.

The built-in **Refresh** button only *checks*; once it reports updates you still have to open each plugin's page, click **Update**, and confirm. This plugin puts checking, selecting, upgrading, and the results on one screen.

## What it does

1. On open, lists every plugin installed from a registry (`update: 'registry'`); each row starts as **Waiting**.
2. Then checks them one at a time: the row being checked reads **Checking…** and settles into **Updatable → 1.2.0**, **Up to date**, **Blocked: needs a newer DSH**, or **Check failed: reason**. The rule is exactly the page's own: the target must declare a bundle, accept the running DSH version, be neither deprecated nor a prerelease; the newest match wins.
3. Updatable rows carry a checkbox and are selected by default; up-to-date and blocked rows stay in the list for comparison — the tab never claims everything is current while a newer version exists.
4. **Update all** upgrades the selected plugins one after another; each row becomes updating, updated, updated-after-restart, or the failure reason.
5. The header always shows progress or a result summary, such as `Checked 20:43 · 2 updatable · 12 up to date · 2 blocked`.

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
- Whether an update needs a restart is up to the Host (no HMR means a restart); the tab marks those rows.

## Layout

| File | Purpose |
| --- | --- |
| `package.json` | Declares the bundle patch and the browser module (`dsh.bundle.patch`, `dsh.client`) |
| `cordis.patch.yml` | Inserts one plugin row into the profile |
| `lib/index.js` | Host half: empty, this plugin only contributes UI |
| `lib/client.js` | Browser half: registers the **Bulk update** tab |
| `test/render.test.mjs` | Runs the check/update/render logic in Node against a minimal React stub |

The host half adds no service, route, or tool. Everything comes from the `pluginManager` Remote the Plugins page already uses: `listBundles`, `listVersions`, `updateBundle`.
