const assert = require('node:assert/strict');
const { createAutoGrouper } = require('./extension/background.js');
const event = () => {
  const listeners = [];
  return { addListener: fn => listeners.push(fn), emit: (...args) => listeners.forEach(fn => fn(...args)) };
};
async function main() {
  const settings = { 'autoGroup:example.com': true };
  const tabs = new Map();
  const groups = new Map();
  let nextGroup = 0;
  let groupCalls = 0;
  let dissolveSingleTabGroups = false;
  const api = {
    tabs: {
      onCreated: event(), onUpdated: event(), onAttached: event(),
      get: async id => { if (!tabs.has(id)) throw new Error('Closed'); return { ...tabs.get(id) }; },
      query: async ({ windowId } = {}) => [...tabs.values()].filter(t => windowId === undefined || t.windowId === windowId),
      group: async options => {
        groupCalls++;
        const id = options.groupId ?? ++nextGroup;
        if (!groups.has(id)) groups.set(id, { id, windowId: options.createProperties.windowId });
        for (const tabId of options.tabIds) tabs.get(tabId).groupId = id;
        const members = [...tabs.values()].filter(t => t.groupId === id);
        if (dissolveSingleTabGroups && members.length < 2) { // Vivaldi tab stacks.
          members.forEach(t => { t.groupId = -1; });
          groups.delete(id);
        }
        return id;
      },
    },
    tabGroups: {
      query: async ({ windowId }) => [...groups.values()].filter(g => g.windowId === windowId),
      update: async (id, change) => Object.assign(groups.get(id) ?? { id, windowId: -1 }, change),
    },
    storage: { local: { get: async keys => Object.fromEntries(keys.map(key => [key, settings[key]])) }, onChanged: event() },
    runtime: { onStartup: event(), onInstalled: event() },
  };
  let worker = createAutoGrouper(api);
  function add(id, url, extra = {}) {
    const tab = { id, url, windowId: 1, groupId: -1, ...extra };
    tabs.set(id, tab);
    api.tabs.onCreated.emit(tab);
  }
  add(1, 'https://example.com/a');
  add(2, 'https://example.com/b');
  await worker.idle();
  assert.equal(groups.size, 1, 'simultaneous tabs reuse one group');
  assert.equal(tabs.get(1).groupId, tabs.get(2).groupId);
  add(3, 'about:blank');
  await worker.idle();
  tabs.get(3).url = 'https://example.com/c';
  api.tabs.onUpdated.emit(3, { url: tabs.get(3).url });
  await worker.idle();
  assert.equal(tabs.get(3).groupId, tabs.get(1).groupId, 'late URL joins group');
  const calls = groupCalls;
  api.tabs.onUpdated.emit(3, { status: 'complete' });
  api.tabs.onUpdated.emit(3, { groupId: tabs.get(3).groupId });
  await worker.idle();
  assert.equal(groupCalls, calls, 'already grouped tabs do not loop');
  add(4, 'https://example.com/', { pinned: true });
  add(5, 'https://sub.example.com/');
  add(6, 'https://other.com/');
  add(7, 'https://example.com/', { windowId: 2 });
  await worker.idle();
  for (const id of [4, 5, 6]) assert.equal(tabs.get(id).groupId, -1);
  assert.notEqual(tabs.get(7).groupId, tabs.get(1).groupId, 'windows remain separate');
  settings['autoGroup:example.com'] = false;
  add(8, 'https://example.com/');
  await worker.idle();
  assert.equal(tabs.get(8).groupId, -1, 'disabled domain remains untouched');
  settings['autoGroup:example.com'] = true;
  api.storage.onChanged.emit({ 'autoGroup:example.com': { newValue: true } }, 'local');
  await worker.idle();
  assert.equal(tabs.get(8).groupId, tabs.get(1).groupId, 'enabling includes existing tabs');
  await worker.scheduleTab(999); // Closed before queued work ran.
  const oldGroup = tabs.get(1).groupId;
  for (const [id, tab] of tabs) if (tab.groupId === oldGroup) tabs.delete(id);
  groups.delete(oldGroup); // Native browser behavior when the last tab closes.
  add(9, 'https://example.com/');
  await worker.idle();
  assert.notEqual(tabs.get(9).groupId, oldGroup, 'recreates deleted group without stale IDs');
  // Simulate a background restart: listeners and queue are new, storage persists.
  for (const name of ['onCreated', 'onUpdated', 'onAttached']) api.tabs[name] = event();
  api.storage.onChanged = event();
  api.runtime.onStartup = event();
  api.runtime.onInstalled = event();
  worker = createAutoGrouper(api);
  add(10, 'https://example.com/');
  await worker.idle();
  assert.equal(tabs.get(10).groupId, tabs.get(9).groupId, 'preference survives restart');
  settings.autoGroupAll = true;
  settings['autoGroup:other.com'] = false;
  api.storage.onChanged.emit({ autoGroupAll: { newValue: true } }, 'local');
  await worker.idle();
  assert.notEqual(tabs.get(6).groupId, -1, 'global enable groups existing opted-out domains');
  add(11, 'https://new-domain.com/');
  add(12, 'about:blank');
  await worker.idle();
  assert.notEqual(tabs.get(11).groupId, -1, 'global enable groups new domains');
  assert.equal(tabs.get(12).groupId, -1);
  assert.equal(tabs.get(4).groupId, -1, 'global enable preserves pinned tabs');
  settings.autoGroupAll = false;
  add(13, 'https://other.com/');
  add(14, 'https://example.com/');
  await worker.idle();
  assert.equal(tabs.get(13).groupId, -1, 'disabling global restores per-domain opt-out');
  assert.notEqual(tabs.get(14).groupId, -1, 'per-domain opt-in remains saved');
  dissolveSingleTabGroups = true;
  settings['autoGroup:vivaldi.com'] = true;
  add(15, 'https://vivaldi.com/a');
  await worker.idle();
  assert.equal(tabs.get(15).groupId, -1, 'Vivaldi drops a one-tab stack');
  add(16, 'https://vivaldi.com/b');
  await worker.idle();
  assert.notEqual(tabs.get(15).groupId, -1, 'second tab stacks with the first');
  assert.equal(tabs.get(15).groupId, tabs.get(16).groupId);
  console.log('PASS: auto grouping handles concurrent opens, delayed URLs, opt-in, pinned tabs, windows, cleanup/recreation, restarts, and Vivaldi stacks');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
