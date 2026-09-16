function groupTabsByHost(tabs) {
  const groups = {};
  for (const tab of tabs) {
    let host;
    try {
      const url = new URL(tab.url);
      host = (url.protocol === 'http:' || url.protocol === 'https:')
        ? url.hostname
        : 'chrome & system pages';
    } catch {
      host = 'chrome & system pages';
    }
    if (!groups[host]) groups[host] = [];
    groups[host].push({ id: tab.id, url: tab.url, index: tab.index });
  }
  return groups;
}

function sortedHosts(groups) {
  return Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
}

function hostnameIcon(hostname) {
  let hash = 5381;
  for (let i = 0; i < hostname.length; i++) {
    hash = ((hash << 5) + hash) + hostname.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 36;
}

async function groupAllTabs(host, api) {
  if (!api.tabs.group || !api.tabGroups?.query || !api.tabGroups?.update) {
    throw new Error('Tab groups are not supported in this browser.');
  }
  // Query again so closed, navigated, or newly opened tabs are handled correctly.
  const tabs = await api.tabs.query({ currentWindow: true });
  const matching = tabs.filter(tab => {
    try {
      const url = new URL(tab.url);
      return ['http:', 'https:'].includes(url.protocol) && url.hostname === host;
    } catch { return false; }
  });
  const eligible = matching.filter(tab => !tab.pinned);
  if (!eligible.length) throw new Error('No unpinned tabs to group for this host.');
  const windowId = eligible[0].windowId;
  const groups = await api.tabGroups.query({ windowId });
  const existing = groups.find(group => group.title === host);
  const options = { tabIds: eligible.map(tab => tab.id) };
  if (existing) options.groupId = existing.id;
  else options.createProperties = { windowId };
  const groupId = await api.tabs.group(options);
  await api.tabGroups.update(groupId, { title: host });
  return { count: eligible.length, skipped: matching.length - eligible.length };
}

function render(groups, settings = {}) {
  const api = typeof browser !== 'undefined' ? browser : chrome;
  const globalCheck = document.getElementById('auto-group-all');
  const refreshChecks = [];
  globalCheck.checked = settings.autoGroupAll === true;
  globalCheck.disabled = !(api.storage?.local && api.tabs.group && api.tabGroups?.query && api.tabGroups?.update);
  globalCheck.addEventListener('change', async () => {
    const previous = settings.autoGroupAll === true;
    settings.autoGroupAll = globalCheck.checked;
    globalCheck.disabled = true;
    refreshChecks.forEach(refresh => refresh());
    try {
      await api.storage.local.set({ autoGroupAll: settings.autoGroupAll });
      document.getElementById('status').textContent = settings.autoGroupAll
        ? 'Auto grouping enabled for every domain.'
        : 'Auto grouping now follows your per-domain settings.';
    } catch (error) {
      settings.autoGroupAll = previous;
      globalCheck.checked = previous;
      document.getElementById('status').textContent = `Auto group: ${error.message}`;
    } finally {
      globalCheck.disabled = false;
      refreshChecks.forEach(refresh => refresh());
    }
  });
  const list = document.getElementById('host-list');
  const sorted = sortedHosts(groups);
  if (sorted.length === 0) {
    list.appendChild(makeEmpty());
    return;
  }
  list.replaceChildren();
  for (const [host, tabObjects] of sorted) {
    const row = document.createElement('div');
    row.className = 'row';

    const icon = document.createElement('img');
    icon.src = `fieri/${hostnameIcon(host)}.png`;
    icon.className = 'host-icon';

    const span = document.createElement('span');
    span.className = 'host';
    span.textContent = `${host} (${tabObjects.length} tab${tabObjects.length === 1 ? '' : 's'})`;

    const btn = document.createElement('button');
    btn.textContent = 'Close';

    const api = typeof browser !== 'undefined' ? browser : chrome;
    const autoLabel = document.createElement('label');
    autoLabel.className = 'auto-group';
    const autoCheck = document.createElement('input');
    autoCheck.type = 'checkbox';
    const preferenceKey = `autoGroup:${host}`;
    const canAutoGroup = !!api.storage?.local && host !== 'chrome & system pages' &&
      !!(api.tabs.group && api.tabGroups?.query && api.tabGroups?.update);
    let saving = false;
    const refreshCheck = () => {
      autoLabel.hidden = settings.autoGroupAll === true;
      autoCheck.checked = (canAutoGroup && settings.autoGroupAll === true) || settings[preferenceKey] === true;
      autoCheck.disabled = !canAutoGroup || saving || settings.autoGroupAll === true;
    };
    refreshChecks.push(refreshCheck);
    refreshCheck();
    autoCheck.setAttribute('aria-label', `Auto group ${host}`);
    autoLabel.title = canAutoGroup
      ? `Automatically group tabs from ${host} in each window; pinned tabs stay pinned.`
      : 'Auto grouping requires storage permission and native tab-group support. Reload the extension after updating.';
    autoLabel.append(autoCheck, document.createTextNode('Auto group'));
    autoCheck.addEventListener('change', async () => {
      const enabled = autoCheck.checked;
      saving = true;
      autoCheck.disabled = true;
      try {
        await api.storage.local.set({ [preferenceKey]: enabled });
        settings[preferenceKey] = enabled;
        document.getElementById('status').textContent =
          `Auto grouping ${enabled ? 'enabled' : 'disabled'} for ${host}.`;
      } catch (error) {
        autoCheck.checked = !enabled;
        document.getElementById('status').textContent = `Auto group: ${error.message}`;
      } finally {
        saving = false;
        refreshCheck();
      }
    });

    const groupBtn = document.createElement('button');
    groupBtn.textContent = 'Group';
    groupBtn.title = `Group unpinned tabs from ${host}`;
    groupBtn.disabled = host === 'chrome & system pages';
    if (groupBtn.disabled) groupBtn.title = 'Group all is available for website tabs.';
    groupBtn.addEventListener('click', async () => {
      groupBtn.disabled = true;
      btn.disabled = true;
      const status = document.getElementById('status');
      status.textContent = '';
      try {
        const api = typeof browser !== 'undefined' ? browser : chrome;
        const result = await groupAllTabs(host, api);
        status.textContent = `Grouped ${result.count} tabs under ${host}.` +
          (result.skipped ? ` Left ${result.skipped} pinned tabs in place.` : '');
      } catch (error) {
        status.textContent = `Group all: ${error.message}`;
      } finally {
        groupBtn.disabled = false;
        btn.disabled = false;
      }
    });

    function handleCloseAll() {
      groupBtn.disabled = true;
      const ids = tabObjects.map(t => t.id);
      const sortedByIndex = [...tabObjects].sort((a, b) => a.index - b.index);

      // Swap to icy blue countdown button immediately
      row.style.pointerEvents = 'none';
      btn.style.pointerEvents = 'auto';
      btn.style.background = 'linear-gradient(135deg, #00b4d8, #90e0ef)';
      btn.removeEventListener('click', handleCloseAll);
      btn.addEventListener('click', handleUndo, { once: true });

      let secondsLeft = 10;
      btn.textContent = `Undo (${secondsLeft}s)`;
      const countdown = setInterval(() => {
        secondsLeft--;
        btn.textContent = `Undo (${secondsLeft}s)`;
      }, 1000);

      const timer = setTimeout(() => {
        clearInterval(countdown);
        row.style.transition = 'opacity 0.3s';
        row.style.opacity = '0';
        setTimeout(() => { row.remove(); checkEmpty(); }, 300);
      }, 10000);

      // Remove tabs immediately. In Chrome, if the active tab is in this group,
      // the popup will close (Chrome limitation — any active-tab change dismisses
      // the popup, including the workaround of switching first). When the active
      // tab is not in the group the popup stays open and undo works normally.
      chrome.tabs.remove(ids);

      function handleUndo() {
        clearTimeout(timer);
        clearInterval(countdown);
        // Restore the row immediately.
        row.style.transition = '';
        row.style.pointerEvents = '';
        btn.style.background = '';
        btn.textContent = 'Close';
        btn.removeEventListener('click', handleUndo);
        btn.addEventListener('click', handleCloseAll);
        // Recreate tabs in the background and update tabObjects with new IDs
        // so that a subsequent Close All on this row works correctly.
        // No re-render — that would clear the row before Chrome has registered
        // the new tabs in chrome.tabs.query.
        const newTabObjects = [];
        function recreate(i) {
          if (i >= sortedByIndex.length) {
            tabObjects.splice(0, tabObjects.length, ...newTabObjects);
            groupBtn.disabled = host === 'chrome & system pages';
            return;
          }
          chrome.tabs.create({ url: sortedByIndex[i].url, active: false, index: sortedByIndex[i].index }, (newTab) => {
            if (newTab) newTabObjects.push({ id: newTab.id, url: sortedByIndex[i].url, index: newTab.index });
            recreate(i + 1);
          });
        }
        recreate(0);
      }
    }

    btn.addEventListener('click', handleCloseAll);

    row.appendChild(icon);
    row.appendChild(span);
    row.appendChild(autoLabel);
    row.appendChild(groupBtn);
    row.appendChild(btn);
    list.appendChild(row);
  }
}

function makeEmpty() {
  const empty = document.createElement('div');
  empty.id = 'empty';
  const left = document.createElement('img');
  left.src = 'fieri/23.png';
  left.style.cssText = 'width:28px;height:28px;vertical-align:middle;margin-right:8px;';
  const right = document.createElement('img');
  right.src = 'fieri/34.png';
  right.style.cssText = 'width:28px;height:28px;vertical-align:middle;margin-left:8px;';
  empty.appendChild(left);
  empty.appendChild(document.createTextNode('No tabs in Flavortown'));
  empty.appendChild(right);
  return empty;
}

function checkEmpty() {
  const list = document.getElementById('host-list');
  if (list.querySelectorAll('.row').length === 0) {
    list.replaceChildren();
    list.appendChild(makeEmpty());
  }
}

if (typeof chrome !== 'undefined' && chrome.tabs) {
  document.addEventListener('DOMContentLoaded', async () => {
    const api = typeof browser !== 'undefined' ? browser : chrome;
    // Shortcut decoration must never prevent the tab list from loading.
    try {
      chrome.commands?.getAll((commands) => {
        const action = commands?.find(command => command.name === '_execute_action');
        document.getElementById('shortcut-hint').textContent = action?.shortcut || '';
      });
    } catch { /* The tab list remains usable without a shortcut hint. */ }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const buttons = Array.from(document.querySelectorAll('#auto-group-all:not(:disabled), #host-list button:not(:disabled), #host-list input:not(:disabled)'));
      if (buttons.length === 0) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

    let settings = {};
    let storageError = '';
    try {
      if (!api.storage?.local) throw new Error('Storage permission is unavailable');
      settings = await api.storage.local.get(null);
    } catch (error) {
      storageError = `Auto group settings unavailable. Reload the extension from your browser's extensions page. ${error.message}`;
    }
    try {
      const tabs = await api.tabs.query({ currentWindow: true });
      render(groupTabsByHost(tabs), settings);
      document.getElementById('status').textContent = storageError;
    } catch (error) {
      document.getElementById('status').textContent = `Could not load tabs: ${error.message}`;
    }
  });
}

if (typeof module !== 'undefined') {
  module.exports = { groupTabsByHost, sortedHosts, hostnameIcon, groupAllTabs };
}
