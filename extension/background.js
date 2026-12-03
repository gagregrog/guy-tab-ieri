const AUTO_GROUP_PREFIX = 'autoGroup:';

function tabHostname(tab) {
  try {
    const url = new URL(tab.pendingUrl || tab.url);
    return ['http:', 'https:'].includes(url.protocol) ? url.hostname : null;
  } catch { return null; }
}

function createAutoGrouper(api) {
  // Serialize events: several tabs can arrive before a new group has a title.
  let queue = Promise.resolve();
  function enqueue(task) {
    const result = queue.then(task);
    queue = result.catch(error => console.warn('Auto group:', error.message));
    return result;
  }

  async function groupTab(id) {
    if (!api.tabs.group || !api.tabGroups?.query || !api.tabGroups?.update) return;
    let tab;
    try { tab = await api.tabs.get(id); } catch { return; } // Already closed.
    const host = tabHostname(tab);
    if (!host || tab.pinned) return;
    const key = AUTO_GROUP_PREFIX + host;
    const settings = await api.storage.local.get([key, 'autoGroupAll']);
    if (settings.autoGroupAll !== true && settings[key] !== true) return;
    const groups = await api.tabGroups.query({ windowId: tab.windowId });
    const existing = groups.find(group => group.title === host);
    if (existing && tab.groupId === existing.id) return;
    const options = { tabIds: [id] };
    if (existing) options.groupId = existing.id;
    else {
      // Vivaldi dissolves a one-tab group at once, so a new group must take
      // the host's ungrouped tabs with it.
      const peers = await api.tabs.query({ windowId: tab.windowId });
      for (const peer of peers) {
        if (peer.id !== id && !peer.pinned && peer.groupId === -1 && tabHostname(peer) === host) {
          options.tabIds.push(peer.id);
        }
      }
      options.createProperties = { windowId: tab.windowId };
    }
    const groupId = await api.tabs.group(options);
    await api.tabGroups.update(groupId, { title: host });
  }

  function scheduleTab(id) { return enqueue(() => groupTab(id)); }
  function reconcile() {
    return enqueue(async () => {
      for (const tab of await api.tabs.query({})) await groupTab(tab.id);
    });
  }

  api.tabs.onCreated.addListener(tab => { scheduleTab(tab.id); });
  api.tabs.onUpdated.addListener((id, change) => {
    // New tabs often have no URL until their first navigation. Ignore groupId
    // changes caused by us so grouping does not trigger a feedback loop.
    if (change.url !== undefined || change.status === 'complete' || change.pinned === false) {
      scheduleTab(id);
    }
  });
  api.tabs.onAttached.addListener(id => { scheduleTab(id); });
  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.entries(changes).some(([key, value]) =>
      (key === 'autoGroupAll' || key.startsWith(AUTO_GROUP_PREFIX)) && value.newValue === true)) reconcile();
  });
  api.runtime.onStartup.addListener(() => { reconcile(); });
  api.runtime.onInstalled.addListener(() => { reconcile(); });
  // Native groups are removed by the browser when their last tab closes.
  // Keep the hostname preference so a later tab recreates its group.
  return { scheduleTab, reconcile, idle: () => queue };
}

if (typeof module !== 'undefined') module.exports = { createAutoGrouper, tabHostname };
else createAutoGrouper(typeof browser !== 'undefined' ? browser : chrome);
