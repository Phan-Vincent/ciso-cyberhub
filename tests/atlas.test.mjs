// Hardware Atlas and Network CLI Lab: models match the page text, the engine's geometry helpers are
// correct, the IOS console behaves like IOS, and every hardening task can actually be completed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = mkdtempSync(join(tmpdir(), 'atlas-'));
for (const f of ['hw3d', 'atlasmodels', 'ios']) writeFileSync(join(dir, f + '.js'), stripTypeScriptTypes(readFileSync(new URL(`../web/${f}.ts`, import.meta.url), 'utf8'), { mode: 'strip' }));
const M = await import(pathToFileURL(join(dir, 'atlasmodels.js')).href);
const H = await import(pathToFileURL(join(dir, 'hw3d.js')).href);
const I = await import(pathToFileURL(join(dir, 'ios.js')).href);
const py = readFileSync(new URL('../hub/atlas.py', import.meta.url), 'utf8');
const idsIn = name => [...py.slice(py.indexOf(name + ' = ['), py.indexOf(']\n', py.indexOf(name + ' = [')) + 2).matchAll(/^\s+\('[^']+', '([a-z]+)'/gm)].map(m => m[1]);
const run = (s, lines) => { const out = []; for (const l of lines) out.push(...s.input(l)); return out; };

test('every server part in the page has geometry, and every model part is described', () => {
  const keys = [...new Set(M.serverParts().map(p => p.grp || p.id))].sort();
  assert.deepEqual(idsIn('SERVER_PARTS').sort(), keys);
});
test('every rack device in the page has geometry, and every model part is described', () => {
  assert.deepEqual(idsIn('RACK_DEVICES').sort(), [...new Set(M.rackParts().map(p => p.grp || p.id))].sort());
});
test('the rack is a real 42U layout: no unit is used twice and every empty unit has a blanking panel', () => {
  const used = new Map(); for (const d of M.RACK) for (let k = 0; k < d.h; k++) { assert.ok(!used.has(d.u + k), `U${d.u + k} used twice`); used.set(d.u + k, d.id); }
  assert.ok([...used.keys()].every(u => u >= 1 && u <= 42));
  const blank = M.rackParts().find(p => p.id === 'blank'); assert.equal(blank.prims.length / 3, 42 - used.size);
});
test('the access switch has 48 copper ports and 4 uplinks with LEDs, odd ports on the top row', () => {
  for (let n = 1; n <= 48; n++) assert.ok(M.ledPos('switch', `GigabitEthernet1/0/${n}`), `port ${n}`);
  for (let n = 1; n <= 4; n++) assert.ok(M.ledPos('switch', `TenGigabitEthernet1/1/${n}`));
  assert.ok(M.ledPos('switch', 'GigabitEthernet1/0/1')[1] > M.ledPos('switch', 'GigabitEthernet1/0/2')[1], 'port 1 above port 2');
  assert.equal(M.ledPos('switch', 'GigabitEthernet1/0/1')[0], M.ledPos('switch', 'GigabitEthernet1/0/2')[0]);
});
test('engine geometry: a box has 12 triangles and 12 edges; along() walks a polyline by length', () => {
  const b = H.buildPart({ id: 'x', prims: [{ k: 'box', p: [0, 0, 0], s: [2, 2, 2] }] }, { steel: { c: [1, 1, 1] } });
  assert.equal(b.tri.length / 10, 36); assert.equal(b.lines.length / 4, 24); assert.deepEqual(b.min, [-1, -1, -1]);
  assert.deepEqual(H.along([[0, 0, 0], [10, 0, 0], [10, 10, 0]], .75), [10, 5, 0]);
});

test('IOS: abbreviations, ambiguity, the caret and the DNS-lookup surprise', () => {
  const s = new I.IOS('switch');
  assert.match(run(s, ['shwo']).join('\n'), /Translating "shwo"/);
  run(s, ['en', 'cisco']); assert.equal(s.mode, 'exec');
  assert.deepEqual(run(s, ['co']), ['% Ambiguous command:  "co"']);
  run(s, ['conf t']); assert.equal(s.prompt(), 'Switch(config)#');
  const bad = run(s, ['hostnme X']); assert.equal(bad[0].indexOf('^'), 'Switch(config)#'.length); assert.match(bad[1], /Invalid input detected/);
  assert.deepEqual(run(s, ['interface']), ['% Incomplete command.', '']);
  run(s, ['no ip domain-lookup', 'end']); assert.deepEqual(run(s, ['shwo']), ['% Unknown command or computer name, or unable to find computer address']);
});
test('IOS: sub-modes fall back to global commands, ranges expand, VLANs are created on demand', () => {
  const s = new I.IOS('switch'); run(s, ['en', 'cisco', 'conf t', 'int range g1/0/21 - 23 , g1/0/25 - 48']);
  assert.equal(s.sel.length, 27); assert.equal(s.prompt(), 'Switch(config-if-range)#');
  assert.match(run(s, ['sw acc vl 999']).join('\n'), /Creating vlan 999/);
  run(s, ['hostname ACC-SW1']); assert.equal(s.mode, 'config'); assert.equal(s.dev.hostname, 'ACC-SW1');
  assert.equal(I.expandRange(s.dev, 'gi1/0/1-20').length, 20); assert.equal(I.expandRange(s.dev, 'g1/0/49'), null);
  assert.deepEqual(I.vlanList('10,30-32'), [10, 30, 31, 32]);
});
test('IOS: running vs startup config, and reload throws away unsaved changes', () => {
  const s = new I.IOS('router'); run(s, ['en', 'cisco', 'conf t', 'hostname EDGE-R1', 'end', 'reload', 'no', '']);
  assert.equal(s.dev.hostname, 'Router'); assert.equal(s.mode, 'user');
  run(s, ['', 'en', 'cisco', 'conf t', 'hostname EDGE-R1', 'end', 'copy run start', '', 'reload', '']); assert.equal(s.dev.hostname, 'EDGE-R1');
});
test('IOS: SSH needs a hostname and a domain first, like the real thing', () => {
  const s = new I.IOS('router'); run(s, ['en', 'cisco', 'conf t']);
  assert.match(run(s, ['crypto key generate rsa modulus 2048']).join(''), /hostname other than Router/);
  run(s, ['hostname R1']); assert.match(run(s, ['crypto key generate rsa modulus 2048']).join(''), /domain-name first/);
  run(s, ['ip domain name lab.local']); assert.match(run(s, ['crypto key generate rsa modulus 2048']).join('\n'), /SSH-5-ENABLED: SSH 2.0/);
});
test('type 7 passwords decode, which is why enable secret exists', () => {
  assert.equal(I.unType7('0822455D0A16'), 'cisco'); assert.equal(I.unType7(I.type7('Correct-Horse', 4)), 'Correct-Horse');
});
test('show commands use IOS layouts', () => {
  const s = new I.IOS('switch'); run(s, ['en', 'cisco']);
  const v = run(s, ['show vlan brief']); assert.equal(v[1], 'VLAN Name                             Status    Ports'); assert.match(v.join('\n'), /1002 fddi-default\s+act\/unsup/);
  const b = run(s, ['sh ip int br']); assert.match(b[0], /^Interface\s+IP-Address\s+OK\? Method Status\s+Protocol$/);
  assert.match(run(s, ['sh run | include hostname']).join(''), /^hostname Switch$/);
});

const SOLVE = {
  router: ['en', 'cisco', 'conf t', 'hostname EDGE-R1', 'enable secret Sup3r-S3cret!', 'no enable password', 'service password-encryption', 'int g0/0/0', 'ip add 203.0.113.2 255.255.255.252', 'no shut', 'no cdp enable',
    'int g0/0/1', 'ip address 10.0.0.1 255.255.255.252', 'no shutdown', 'exit', 'ip route 0.0.0.0 0.0.0.0 203.0.113.1', 'ip domain name campus.local', 'crypto key generate rsa modulus 2048', 'ip ssh version 2',
    'username admin privilege 15 secret Corr3ct-Horse!', 'access-list 10 permit 10.10.99.0 0.0.0.255', 'line vty 0 15', 'login local', 'transport input ssh', 'access-class 10 in', 'exit', 'no ip http server', 'no ip http secure-server',
    'banner motd # Authorised access only. #', 'end', 'copy running-config startup-config', ''],
  switch: ['en', 'cisco', 'conf t', 'hostname ACC-SW1', 'enable secret Sup3r-S3cret!', 'no enable password', 'vlan 10', 'name STAFF', 'vlan 30', 'name WIFI', 'vlan 99', 'name MGMT', 'vlan 999', 'name PARKING',
    'interface range g1/0/1 - 20', 'switchport mode access', 'switchport access vlan 10', 'spanning-tree portfast', 'spanning-tree bpduguard enable', 'switchport port-security maximum 2', 'switchport port-security violation restrict', 'switchport port-security',
    'int g1/0/24', 'sw mo acc', 'sw acc vl 30', 'int te1/1/1', 'switchport mode trunk', 'switchport trunk allowed vlan 10,30,99', 'switchport trunk native vlan 999', 'switchport nonegotiate', 'ip dhcp snooping trust',
    'interface range g1/0/21 - 23 , g1/0/25 - 48', 'switchport mode access', 'switchport access vlan 999', 'shutdown', 'interface vlan 99', 'ip address 10.10.99.2 255.255.255.0', 'no shutdown', 'exit', 'ip default-gateway 10.10.99.1',
    'ip dhcp snooping', 'ip dhcp snooping vlan 10,30', 'ip domain name campus.local', 'crypto key generate rsa modulus 2048', 'ip ssh version 2', 'username admin privilege 15 secret Corr3ct-Horse!', 'line vty 0 15', 'login local', 'transport input ssh', 'end', 'wr'],
  ap: ['en', 'Cisco', 'conf t', 'hostname AP-1', 'enable secret Sup3r-S3cret!', 'no enable password', 'no dot11 ssid GUEST', 'dot11 ssid CAMPUS-STAFF', 'vlan 30', 'authentication open', 'authentication key-management wpa version 2', 'wpa-psk ascii 0 correct-horse-battery', 'guest-mode',
    'interface dot11Radio0', 'encryption mode ciphers aes-ccm', 'ssid CAMPUS-STAFF', 'no shutdown', 'interface dot11Radio1', 'encryption mode ciphers aes-ccm', 'ssid CAMPUS-STAFF', 'no shutdown',
    'interface bvi1', 'ip address 10.10.30.5 255.255.255.0', 'no shutdown', 'exit', 'ip default-gateway 10.10.30.1', 'no ip http server', 'ip domain name campus.local', 'crypto key generate rsa modulus 2048',
    'username admin privilege 15 secret Corr3ct-Horse!', 'line vty 0 15', 'login local', 'transport input ssh', 'end', 'write memory'],
};
for (const kind of ['router', 'switch', 'ap']) test(`every ${kind} hardening task can be completed, and the attacks then fail`, () => {
  const s = new I.IOS(kind);
  const before = I.ATTACKS[kind].map(a => a.run(new I.IOS(kind)).verdict); assert.ok(before.every(v => v === 'worked'), `${kind} starts vulnerable: ${before}`);
  for (const l of SOLVE[kind]) { const o = s.input(l); assert.ok(!o.some(x => /Invalid input|Incomplete|Ambiguous/.test(x)), `${kind}: "${l}" -> ${o.join(' | ')}`); }
  for (const t of I.TASKS[kind]) assert.ok(t.done(s.dev, s), `${kind}: ${t.title}`);
  for (const a of I.ATTACKS[kind]) assert.equal(a.run(s).verdict, 'blocked', `${kind}: ${a.name}`);
});
test('pings follow the topology: the ISP answers once the WAN is up, the internet once the route exists', () => {
  const s = new I.IOS('router'); run(s, ['en', 'cisco']);
  assert.match(run(s, ['ping 203.0.113.1']).join('\n'), /0 percent/);
  run(s, ['conf t', 'int g0/0/0', 'ip add 203.0.113.2 255.255.255.252', 'no shut', 'end']);
  assert.match(run(s, ['ping 203.0.113.1']).join('\n'), /80 percent/); assert.match(run(s, ['ping 8.8.8.8']).join('\n'), /0 percent/);
  run(s, ['conf t', 'ip route 0.0.0.0 0.0.0.0 203.0.113.1', 'end']); assert.match(run(s, ['ping 8.8.8.8']).join('\n'), /100 percent/);
});
