const assert = require('node:assert/strict');
const { groupAllTabs } = require('./extension/popup.js');

async function main() {
  let tabs = [
    { id: 1, windowId: 7, url: 'https://example.com/a' },
    { id: 2, windowId: 7, url: 'https://example.com/b', pinned: true },
    { id: 3, windowId: 7, url: 'https://sub.example.com/' },
    { id: 4, windowId: 7, url: 'about:blank' },
    { id: 5, windowId: 7, url: 'http://example.com/c' },
  ];
  let groups = [];
  let grouped;
  let updated;
  const api = {
    tabs: {
      query: async options => {
        assert.deepEqual(options, { currentWindow: true });
        return tabs;
      },
      group: async options => { grouped = options; return options.groupId ?? 42; },
    },
    tabGroups: {
      query: async options => {
        assert.deepEqual(options, { windowId: 7 });
        return groups;
      },
      update: async (id, options) => { updated = { id, ...options }; },
    },
  };
  assert.deepEqual(await groupAllTabs('example.com', api), { count: 2, skipped: 1 });
  assert.deepEqual(grouped, { tabIds: [1, 5], createProperties: { windowId: 7 } });
  assert.deepEqual(updated, { id: 42, title: 'example.com' });
  groups = [{ id: 8, title: 'example.com' }];
  await groupAllTabs('example.com', api);
  assert.deepEqual(grouped, { tabIds: [1, 5], groupId: 8 });
  tabs = tabs.filter(tab => tab.id === 2);
  await assert.rejects(groupAllTabs('example.com', api), /No unpinned tabs/);
  await assert.rejects(groupAllTabs('missing.com', api), /No unpinned tabs/);
  await assert.rejects(groupAllTabs('example.com', { tabs: {} }), /not supported/);
  api.tabs.query = async () => { throw new Error('Browser failure'); };
  await assert.rejects(groupAllTabs('example.com', api), /Browser failure/);
  console.log('PASS: Group all creates/reuses groups, scopes tabs, preserves pinned tabs, and reports failures');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
