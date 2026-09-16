const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function openPopup(storage, commands) {
  const handlers = {};
  function element() {
    return {
      children: [], style: {}, textContent: '', handlers: {},
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener(name, fn) { this.handlers[name] = fn; }, setAttribute() {},
    };
  }
  const nodes = Object.fromEntries(['host-list', 'status', 'shortcut-hint', 'auto-group-all'].map(id => [id, element()]));
  const document = {
    getElementById: id => nodes[id],
    createElement: element,
    createTextNode: text => ({ textContent: text }),
    addEventListener: (name, handler) => { handlers[name] = handler; },
  };
  const chrome = {
    storage, commands,
    tabs: { query: async () => [{ id: 1, index: 0, url: 'https://example.com/' }], group() {} },
    tabGroups: { query() {}, update() {} },
  };
  vm.runInNewContext(fs.readFileSync('extension/popup.js', 'utf8'), { chrome, document, URL });
  await handlers.DOMContentLoaded();
  assert.equal(nodes['host-list'].children.length, 1, 'tab row renders');
  const row = nodes['host-list'].children[0];
  assert.equal(row.children[1].textContent, 'example.com (1 tab)');
  return { nodes, label: row.children[2], checkbox: row.children[2].children[0] };
}
(async () => {
  const missing = await openPopup(undefined, undefined);
  assert.equal(missing.checkbox.disabled, true);
  assert.match(missing.nodes.status.textContent, /Reload the extension/);
  const failed = await openPopup({ local: { get: async () => { throw new Error('Read failed'); } } });
  assert.match(failed.nodes.status.textContent, /Read failed/);
  const success = await openPopup({ local: { get: async () => ({ 'autoGroup:example.com': true }) } },
    { getAll() { throw new Error('Shortcut unavailable'); } });
  assert.equal(success.checkbox.checked, true);
  assert.equal(success.nodes.status.textContent, '');
  const saved = { autoGroupAll: true, 'autoGroup:example.com': false };
  const global = await openPopup({ local: {
    get: async () => ({ ...saved }),
    set: async values => Object.assign(saved, values),
  } });
  const toggle = global.nodes['auto-group-all'];
  assert.equal(toggle.checked, true);
  assert.equal(global.checkbox.disabled, true);
  assert.equal(global.label.hidden, true);
  assert.equal(global.checkbox.checked, true);
  toggle.checked = false;
  await toggle.handlers.change();
  assert.equal(global.checkbox.disabled, false);
  assert.equal(global.label.hidden, false);
  assert.equal(global.checkbox.checked, false, 'saved per-domain setting restored');
  assert.equal(saved['autoGroup:example.com'], false);
  toggle.checked = true;
  await toggle.handlers.change();
  assert.equal(global.checkbox.disabled, true);
  assert.equal(saved.autoGroupAll, true);
  assert.equal(global.label.hidden, true);
  const rejected = await openPopup({ local: {
    get: async () => ({}), set: async () => { throw new Error('Write failed'); },
  } });
  rejected.nodes['auto-group-all'].checked = true;
  await rejected.nodes['auto-group-all'].handlers.change();
  assert.equal(rejected.nodes['auto-group-all'].checked, false);
  assert.equal(rejected.checkbox.disabled, false, 'failed save restores controls');
  console.log('PASS: popup renders with missing storage, failed storage, unavailable shortcuts, and saved preferences');
})().catch(error => { console.error(error); process.exitCode = 1; });
