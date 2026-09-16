const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function openPopup(storage, commands) {
  const handlers = {};
  function element() {
    return {
      children: [], style: {}, textContent: '',
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener() {}, setAttribute() {},
    };
  }
  const nodes = Object.fromEntries(['host-list', 'status', 'shortcut-hint'].map(id => [id, element()]));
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
  return { nodes, checkbox: row.children[2].children[0] };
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
  console.log('PASS: popup renders with missing storage, failed storage, unavailable shortcuts, and saved preferences');
})().catch(error => { console.error(error); process.exitCode = 1; });
