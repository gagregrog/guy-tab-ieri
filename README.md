# guy-tab-ieri

> [!WARNING]
> **guy-tab-ieri is deprecated.** It gets no more features or fixes. Its features now live in the Domains panel of [Tabscope](https://github.com/gagregrog/tabscope), a tab finder for Chrome, Brave and other Chromium browsers, and Firefox. Migrate to Tabscope.

## Migrating to Tabscope

1. Install Tabscope from its [releases](https://github.com/gagregrog/tabscope/releases). The [Tabscope README](https://github.com/gagregrog/tabscope#install) explains the steps for each browser.
2. Turn on auto grouping again in Tabscope. Your guy-tab-ieri choices don't carry over.
3. Remove guy-tab-ieri. If both extensions auto group, they move the same tabs.

Open the Tabscope finder with **Ctrl+Shift+F** on macOS (**Alt+Shift+F** on Windows and Linux), then press **^g** to open the Domains panel. It lists your open tabs by hostname, in every window:

| guy-tab-ieri | Tabscope Domains panel |
| --- | --- |
| **Group** | **⏎** or click the domain. Press it again to ungroup. |
| **Auto group** checkbox | **^a** on the domain |
| **Auto group all** | **Auto group every domain** on Tabscope's settings page (**^,**). While it is on, **^a** excludes a domain. |
| **Close** | **^d**. **^z** reopens the tabs within 10 seconds. |

Tabscope's settings page lists your auto grouped and excluded domains, and reports what each change did to your tabs.

The rest of this README documents guy-tab-ieri.

![Demo](demo.gif)

A cross-browser extension (Chrome/Firefox) that lets you close all tabs from the same hostname in one click, themed to Guy Fieri.

## Usage

Click the extension icon in your toolbar. The popup lists every hostname open in the current window, sorted by tab count. Click **Close** next to a host to close all its tabs immediately.

You can also open the popup with **Ctrl+Shift+Y** (**Command+Shift+Y** on macOS). The popup shows the currently assigned shortcut, including any customization in your browser's extension shortcut settings.

System pages (`chrome://`, `about:`, `file://`, etc.) are grouped under **chrome & system pages** and can be closed the same way.

Click **Group** beside a hostname to gather its unpinned tabs in the current window into a native tab group named after that hostname. Collapse or expand the group using the browser's tab bar. An existing group with that name is reused; tabs in other groups are moved into it. Pinned tabs stay pinned, and subdomains stay separate. System pages cannot be grouped with Group all. Browsers without the tab-group API show an unsupported message.

Check **Auto group** beside a hostname to automatically group its existing and future unpinned tabs. The preference is saved across browser restarts and applies separately in each window, including when a tab navigates to that hostname. Unchecking stops automatic grouping and leaves existing groups intact. Closing the last tab removes the native group; opening that hostname again recreates it if Auto group is still enabled. Subdomains have separate preferences. This requires native tab-group support (desktop Chrome 121+ or Firefox 142+ for this extension); Arc's folders are not supported by this feature. In Vivaldi, groups appear as tab stacks, and a stack needs at least two tabs, so a hostname stacks once its second tab opens.

**Auto group all** in the upper-left corner enables automatic grouping for every hostname, including existing tabs and new domains. Individual checkboxes are hidden while it is on. Turning it off restores your saved per-domain choices; existing groups stay in place. Pinned tabs and system pages remain excluded.

## Project Structure

```
extension/       Extension source files (load this directory in Chrome)
  manifest.json
  popup.html
  popup.js
  background.js    Watches tabs for saved auto-group preferences
build-ff.sh         Packages the extension into guy-tab-ieri.xpi (Firefox)
firefox-manifest.json  Firefox-specific manifest overrides used by the build
test.js          Unit tests (Node.js)
```

## Development

### Run tests

```bash
node test.js
node test-group-all.js
node test-auto-group.js
node test-popup-startup.js
```

### Load in Chrome (unpacked)

1. Go to `chrome://extensions`
2. Enable **Developer mode** (top right toggle)
3. Click **Load unpacked** and select the `extension/` directory

The extension reloads automatically when you edit source files and click the refresh icon on `chrome://extensions`.

### Load in Firefox (temporary)

1. Run `./build-ff.sh` to generate the Firefox package
2. Go to `about:debugging` and click **This Firefox** in the sidebar (or open `about:debugging#/runtime/this-firefox` directly), then click **Load Temporary Add-on**
3. Select the generated `guy-tab-ieri.xpi`

This persists until Firefox restarts. No signing or security-setting changes are needed. After editing the source, run `./build-ff.sh` again and load the rebuilt `.xpi` through **Load Temporary Add-on**. Use the generated package for Firefox; the source `extension/manifest.json` is configured for Chrome.

## Building & Distributing

### Firefox (.xpi)

```bash
./build-ff.sh
```

Produces an unsigned `guy-tab-ieri.xpi` (requires Python 3). Rebuild after source changes before reloading in Firefox.

Both browsers use Manifest V3 and the same JavaScript. Chrome loads `extension/manifest.json` with `background.service_worker`. The Firefox build applies `firefox-manifest.json` to replace that configuration with `background.scripts` and add the Firefox add-on metadata. It never modifies the Chrome source manifest.

### Uploading a new Firefox release

1. Increase `version` in `extension/manifest.json` above the last uploaded version. Keep the add-on ID in `firefox-manifest.json` unchanged.
2. Run `./build-ff.sh` and temporarily test the generated `guy-tab-ieri.xpi` using the steps above.
3. Open the [Mozilla Developer Hub](https://addons.mozilla.org/developers/), select the existing add-on, and upload the `.xpi` as a new version.
4. Complete validation and submission. For self-distribution, download Mozilla's **signed `.xpi`** from the submitted version's page once it is available.
5. Attach that signed file to the project's GitHub release. The locally built, unsigned file is for testing and submission; distribute the signed download from Mozilla.

See [Mozilla's submission instructions](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) for the upload and signing process.

### Installing the signed release (recommended)

Download the latest `.xpi` from the [GitHub Releases](../../releases) page. Because the extension is signed by Mozilla, you can install it directly:

1. In Firefox, go to `about:addons`
2. Click the gear icon → **Install Add-on From File**
3. Select the downloaded `.xpi`

The extension will persist across Firefox restarts without any configuration changes.

For unsigned local builds, use the temporary-install workflow above. Normal Firefox releases require signing for permanent installation.

### Chrome (sharing with a coworker)

Chrome blocks enabling any extension not installed from the Web Store, so `.crx` sideloading doesn't work in modern Chrome. The only reliable options outside the Web Store are:

**Load unpacked** (recommended) — share the `extension/` folder (or a zip of it). Your coworker:

1. Unzips it if necessary
2. Goes to `chrome://extensions`, enables **Developer mode**
3. Clicks **Load unpacked** and selects the folder

**Chrome Web Store** — for broader distribution, submit a zip of `extension/` at the Chrome Developer Dashboard. Required for installs that survive Chrome updates without developer mode.
