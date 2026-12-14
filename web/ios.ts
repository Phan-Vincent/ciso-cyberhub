// A Cisco IOS-style command line for three devices: an edge router, a 48-port PoE access switch and
// an autonomous wireless access point. Pure logic (no DOM) so it runs in Node tests. It follows IOS
// behaviour learners need to recognise: unique-prefix abbreviations, "?" help, Tab completion, the
// caret error, sub-modes that fall back to global commands, running vs startup config, reload,
// interface ranges, VLAN auto-creation, port security, SSH key generation, ACLs and SSIDs.

export type Kind = 'router' | 'switch' | 'ap';
type Mode = 'user' | 'exec' | 'config' | 'if' | 'vlan' | 'line' | 'ssid';
export type Iface = {
  name: string; desc: string; ip: string; mask: string; shut: boolean; link: boolean; peer: string;
  mode: '' | 'access' | 'trunk'; vlan: number; native: number; allowed: string; nonego: boolean;
  ps: boolean; psMax: number; psViol: 'shutdown' | 'restrict' | 'protect'; psSticky: boolean; errdis: boolean;
  portfast: boolean; bpdu: boolean; cdp: boolean; aclIn: string; aclOut: string; trust: boolean; nat: string;
  cipher: string; ssids: string[]; channel: string; poe: boolean;
};
type Line = { pass: string; login: '' | 'login' | 'local'; transport: string; timeout: string; acl: string; sync: boolean };
type Ssid = { auth: string; km: string; psk: string; guest: boolean; vlan: number };
export type Dev = {
  kind: Kind; hostname: string; secret: string; enablePass: string; pwEnc: boolean; domain: string; lookup: boolean; rsa: number; sshVer: number;
  users: { name: string; priv: number; secret: string; type: 'secret' | 'password' }[]; con: Line; vty: Line; banner: string; ifs: Iface[];
  vlans: { id: number; name: string }[]; routes: { net: string; mask: string; hop: string }[]; gw: string; acls: Record<string, string[]>;
  http: boolean; https: boolean; cdp: boolean; minLen: number; blockFor: string; snoop: boolean; snoopVlans: string; stp: string; ntp: string[]; logHosts: string[];
  ssids: Record<string, Ssid>; dirty: boolean; arp: string[];
};

/* ------------------------------------------------------------------ helpers */
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
const isIp = (s: string) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(s);
const ip2n = (s: string) => s.split('.').reduce((a, b) => a * 256 + +b, 0);
const sameNet = (a: string, b: string, m: string) => isIp(a) && isIp(b) && isIp(m) && ((ip2n(a) & ip2n(m)) >>> 0) === ((ip2n(b) & ip2n(m)) >>> 0);
const maskBits = (m: string) => ip2n(m).toString(2).replace(/0/g, '').length;
const netOf = (a: string, m: string) => { const n = (ip2n(a) & ip2n(m)) >>> 0; return [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255].join('.'); };
const pad = (s: string | number, n: number) => String(s).padEnd(n);
/** Cisco "type 7" encoding: reversible, which is the lesson. */
export function type7(p: string, seed = 9): string { const x = 'dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87';
  let o = String(seed).padStart(2, '0'); for (let i = 0; i < p.length; i++) o += (p.charCodeAt(i) ^ x.charCodeAt((seed + i) % 53)).toString(16).toUpperCase().padStart(2, '0'); return o; }
export function unType7(h: string): string { const x = 'dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87'; const seed = +h.slice(0, 2); let o = '';
  for (let i = 2; i < h.length; i += 2) o += String.fromCharCode(parseInt(h.slice(i, i + 2), 16) ^ x.charCodeAt((seed + (i - 2) / 2) % 53)); return o; }
/** A display hash in the shape of an IOS type 9 secret. Not real scrypt: this is a simulator. */
function type9(p: string): string { const A = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'; let h = 2166136261, o = '';
  for (let r = 0; r < 57; r++) { for (const c of p + r) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } o += A[h % 64]; } return `$9$${o.slice(0, 14)}$${o.slice(14)}`; }
function stamp(): string { const d = new Date(); const M = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()];
  const t = (n: number, l = 2) => String(n).padStart(l, '0'); return `*${M} ${t(d.getDate())} ${t(d.getHours())}:${t(d.getMinutes())}:${t(d.getSeconds())}.${t(d.getMilliseconds(), 3)}`; }
const short = (n: string) => n.replace('TenGigabitEthernet', 'Te').replace('GigabitEthernet', 'Gi').replace('Dot11Radio', 'Do');

/* ------------------------------------------------------------------ factory configs: what the last admin left behind */
const iface = (name: string, o: Partial<Iface> = {}): Iface => ({ name, desc: '', ip: '', mask: '', shut: false, link: false, peer: '', mode: '', vlan: 1, native: 1, allowed: 'all', nonego: false,
  ps: false, psMax: 1, psViol: 'shutdown', psSticky: false, errdis: false, portfast: false, bpdu: false, cdp: true, aclIn: '', aclOut: '', trust: false, nat: '', cipher: '', ssids: [], channel: '', poe: false, ...o });
const line = (o: Partial<Line> = {}): Line => ({ pass: '', login: '', transport: '', timeout: '', acl: '', sync: false, ...o });

export function factory(kind: Kind): Dev {
  const base = { kind, secret: '', pwEnc: false, domain: '', lookup: true, rsa: 0, sshVer: 0, users: [], banner: '', vlans: [], routes: [], gw: '', acls: {}, http: true, https: true, cdp: true,
    minLen: 0, blockFor: '', snoop: false, snoopVlans: '', stp: '', ntp: [], logHosts: [], ssids: {}, dirty: false, arp: [] } as Omit<Dev, 'hostname' | 'enablePass' | 'con' | 'vty' | 'ifs'>;
  if (kind === 'router') return { ...base, hostname: 'Router', enablePass: 'cisco', con: line({ login: '' }), vty: line({ pass: 'cisco', login: 'login', transport: 'telnet ssh' }),
    ifs: [iface('GigabitEthernet0/0/0', { shut: true, link: true, peer: 'ISP' }), iface('GigabitEthernet0/0/1', { shut: true, link: true, peer: 'FW-A' }),
      iface('GigabitEthernet0/0/2', { shut: true }), iface('GigabitEthernet0', { link: true, peer: 'OOB-SW1' })] };
  if (kind === 'switch') { const ifs: Iface[] = [];
    for (let i = 1; i <= 48; i++) ifs.push(iface(`GigabitEthernet1/0/${i}`, { link: i <= 20 || i === 24, peer: i === 24 ? 'AP-1' : i <= 20 ? `desk ${i}` : '', poe: true }));
    for (let i = 1; i <= 4; i++) ifs.push(iface(`TenGigabitEthernet1/1/${i}`, { link: i === 1, peer: i === 1 ? 'CORE-SW1' : '' }));
    ifs.push(iface('Vlan1', { shut: true }));
    return { ...base, hostname: 'Switch', enablePass: 'cisco', con: line(), vty: line({ pass: 'cisco', login: 'login', transport: 'telnet ssh' }), ifs }; }
  return { ...base, hostname: 'ap', enablePass: 'Cisco', http: true, con: line(), vty: line({ pass: 'Cisco', login: 'login', transport: 'telnet ssh' }),
    ssids: { GUEST: { auth: 'open', km: '', psk: '', guest: true, vlan: 0 } },
    ifs: [iface('Dot11Radio0', { shut: false, ssids: ['GUEST'], channel: '6' }), iface('Dot11Radio1', { shut: true, channel: '36' }), iface('GigabitEthernet0', { link: true, peer: 'ACC-SW1' }), iface('BVI1')] };
}

/* ------------------------------------------------------------------ grammar */
type Ctx = { s: IOS; args: string[] };
type Entry = { modes: string; kinds: string; pat: string[]; run: (c: Ctx) => string[] | void; pred?: (s: IOS) => boolean };
const E: Entry[] = [];
const cmd = (modes: string, pat: string, run: (c: Ctx) => string[] | void, kinds = 'rsa', pred?: (s: IOS) => boolean) => E.push({ modes, kinds, pat: pat.split(' '), run, pred });
const HELP: Record<string, string> = {
  enable: 'Turn on privileged commands', disable: 'Turn off privileged commands', exit: 'Exit from the current mode', end: 'Exit to privileged EXEC mode', logout: 'Exit from the EXEC',
  configure: 'Enter configuration mode', terminal: 'Configure from the terminal', show: 'Show running system information', ping: 'Send echo messages', traceroute: 'Trace route to destination',
  copy: 'Copy from one file to another', write: 'Write running configuration to memory', memory: 'Write to NV memory', erase: 'Erase a filesystem', reload: 'Halt and perform a cold restart',
  'running-config': 'Current operating configuration', 'startup-config': 'Contents of startup configuration', version: 'System hardware and software status', ip: 'IP information',
  interface: 'Select an interface to configure', interfaces: 'Interface status and configuration', brief: 'Brief summary of IP status and configuration', status: 'Show interface line status',
  trunk: 'Show interface trunk information', vlan: 'VLAN commands', route: 'Establish static routes', 'access-lists': 'List access lists', ssh: 'Configure secure shell',
  'port-security': 'Secure port command', cdp: 'CDP information', neighbors: 'CDP neighbor entries', clock: 'Display the system clock', history: 'Display the session command history',
  users: 'Display information about terminal lines', hostname: 'Set system\'s network name', secret: 'Assign the privileged level secret', password: 'Assign the privileged level password',
  service: 'Modify use of network based services', 'password-encryption': 'Encrypt system passwords', username: 'Establish User Name Authentication', privilege: 'Set user privilege level',
  domain: 'IP DNS Resolver', name: 'Define the default domain name', 'domain-name': 'Define the default domain name', 'domain-lookup': 'Enable IP Domain Name System hostname translation',
  lookup: 'Enable IP Domain Name System hostname translation', crypto: 'Encryption module', key: 'Long term key operations', generate: 'Generate new keys', rsa: 'Generate RSA keys',
  modulus: 'Provide number of modulus bits on the command line', 'general-keys': 'Generate a general purpose RSA key pair', zeroize: 'Remove keys', banner: 'Define a login banner',
  motd: 'Set Message of the Day banner', range: 'interface range command', line: 'Configure a terminal line', console: 'Primary terminal line', vty: 'Virtual terminal',
  'default-gateway': 'Specify default gateway (if not routing IP)', 'access-list': 'Add an access list entry', permit: 'Specify packets to forward', deny: 'Specify packets to reject',
  any: 'Any source host', host: 'A single host address', http: 'HTTP server configuration', server: 'Enable HTTP server', 'secure-server': 'Enable HTTP secure server', run: 'Enable CDP',
  security: 'Infra Security CLIs', passwords: 'Password security configuration', 'min-length': 'Minimum length of passwords', login: 'Enable login checking',
  'block-for': 'Set quiet-mode active time period', attempts: 'Set max number of fail attempts', within: 'Watch period for repeated fail attempts', dhcp: 'Configure DHCP server and relay parameters',
  snooping: 'DHCP Snooping', 'spanning-tree': 'Spanning Tree Subsystem', mode: 'Spanning tree operating mode', 'rapid-pvst': 'Per-Vlan rapid spanning tree mode', pvst: 'Per-Vlan spanning tree mode',
  ntp: 'Configure NTP', logging: 'Modify message logging facilities', dot11: 'IEEE 802.11 config commands', ssid: 'Configure a SSID', do: 'To run exec commands in config mode', no: 'Negate a command or set its defaults',
  description: 'Interface specific description', address: 'Set the IP address of an interface', shutdown: 'Shutdown the selected interface', switchport: 'Set switching mode characteristics',
  access: 'Set access mode characteristics of the interface', native: 'Set trunking native characteristics when interface is in trunking mode', allowed: 'Set allowed VLAN characteristics when interface is in trunking mode',
  add: 'add VLANs to the current list', nonegotiate: 'Device will not engage in negotiation protocol on this interface', maximum: 'Max secure addresses', violation: 'Security violation mode',
  shutdown_v: 'Security violation shutdown mode', restrict: 'Security violation restrict mode', protect: 'Security violation protect mode', 'mac-address': 'Secure mac address', sticky: 'Configure dynamic secure addresses as sticky',
  portfast: 'Spanning tree portfast options', bpduguard: 'Don\'t accept BPDUs on this interface', 'access-group': 'Specify access control for packets', in: 'inbound packets', out: 'outbound packets',
  nat: 'NAT interface commands', inside: 'Inside interface for address translation', outside: 'Outside interface for address translation', speed: 'Configure speed operation', duplex: 'Configure duplex operation',
  trust: 'DHCP Snooping trust config', power: 'Power configuration', inline: 'Inline power configuration', auto: 'Automatically detect and supply inline power', never: 'Never apply inline power',
  encryption: 'Configure radio encryption', ciphers: 'Optional data ciphers', 'aes-ccm': 'WPA AES CCMP', tkip: 'WPA Temporal Key encryption', channel: 'Set the radio frequency', 'station-role': 'Role of the radio in the network', root: 'Root access point or bridge',
  authentication: 'Configure authentication methods', open: 'Open authentication', 'key-management': 'key management', wpa: 'WPA key management', 'wpa-psk': 'Configure WPA shared key', ascii: 'ASCII key',
  'guest-mode': 'Guest mode SSID', local: 'Local password checking', transport: 'Define transport protocols for line', input: 'Define which protocols to use when connecting to the terminal server',
  telnet: 'TCP/IP Telnet protocol', none: 'No protocols', all: 'All protocols', 'exec-timeout': 'Set the EXEC timeout', 'access-class': 'Filter connections based on an IP access list', synchronous: 'Synchronized message output',
  startup: 'Contents of startup configuration', associations: 'Show associated stations', 'mac': 'MAC configuration', 'address-table': 'MAC forwarding table', time: 'Set timeout value', 'time-out': 'Specify connection timeout', 'authentication-retries': 'Specify number of authentication retries',
  general: 'General purpose keys', simulate: 'Try an attack against this device', length: 'Set number of lines on a screen', default: 'Set a command to its defaults',
};
// global (Ctrl+Z / end / exit) behaviour
cmd('ivlsc', 'end', c => { c.s.mode = 'exec'; return [stamp() + ': %SYS-5-CONFIG_I: Configured from console by console']; });
cmd('ivls', 'exit', c => { c.s.mode = 'config'; });
cmd('c', 'exit', c => { c.s.mode = 'exec'; return [stamp() + ': %SYS-5-CONFIG_I: Configured from console by console']; });
cmd('ue', 'exit', c => { c.s.loggedOut = true; return ['', `${c.s.dev.hostname} con0 is now available`, '', 'Press RETURN to get started.']; });
cmd('ue', 'logout', c => { c.s.loggedOut = true; return ['', `${c.s.dev.hostname} con0 is now available`, '', 'Press RETURN to get started.']; });
cmd('u', 'enable', c => { const d = c.s.dev; if (d.secret || d.enablePass) { c.s.pending = { kind: 'enable', tries: 0 }; return []; } c.s.mode = 'exec'; });
cmd('e', 'disable', c => { c.s.mode = 'user'; });
cmd('e', 'configure terminal', c => { c.s.mode = 'config'; return ['Enter configuration commands, one per line.  End with CNTL/Z.']; });
cmd('e', 'terminal length <N:0-512>', () => {});
cmd('ue', 'show version', c => showVersion(c.s.dev));
cmd('e', 'show running-config', c => running(c.s.dev));
cmd('e', 'show running-config interface <IF>', c => runningIf(c.s.dev, c.args[0]));
cmd('e', 'show startup-config', c => { const st = c.s.startup ? JSON.parse(c.s.startup) as Dev : null; if (!st) return ['startup-config is not present']; const r = running(st); return [`Using ${r.join('\n').length} out of 33554432 bytes`, ...r.slice(3)]; });
cmd('ue', 'show ip interface brief', c => ipBrief(c.s.dev));
cmd('ue', 'show interfaces status', c => ifStatus(c.s.dev), 's');
cmd('ue', 'show interfaces trunk', c => ifTrunk(c.s.dev), 's');
cmd('ue', 'show interfaces <IF>', c => ifDetail(c.s.dev, c.args[0]));
cmd('ue', 'show vlan brief', c => vlanBrief(c.s.dev), 's');
cmd('ue', 'show vlan', c => vlanBrief(c.s.dev), 's');
cmd('ue', 'show ip route', c => ipRoute(c.s.dev), 'r');
cmd('ue', 'show access-lists', c => showAcl(c.s.dev));
cmd('ue', 'show ip ssh', c => showSsh(c.s.dev));
cmd('ue', 'show port-security', c => showPsec(c.s.dev), 's');
cmd('ue', 'show port-security interface <IF>', c => showPsecIf(c.s.dev, c.args[0]), 's');
cmd('ue', 'show ip dhcp snooping', c => showSnoop(c.s.dev), 's');
cmd('ue', 'show mac address-table', c => macTable(c.s.dev), 's');
cmd('ue', 'show cdp neighbors', c => cdpNeighbors(c.s.dev));
cmd('ue', 'show dot11 associations', c => dot11Assoc(c.s.dev), 'a');
cmd('ue', 'show clock', () => { const d = new Date(), t = (n: number, l = 2) => String(n).padStart(l, '0'); const [dow, mon, dd, yy] = d.toDateString().split(' ');
  return [`*${t(d.getHours())}:${t(d.getMinutes())}:${t(d.getSeconds())}.${t(d.getMilliseconds(), 3)} UTC ${dow} ${mon} ${dd} ${yy}`]; });
cmd('ue', 'show history', c => c.s.history.slice(-10).map(h => '  ' + h));
cmd('ue', 'show users', c => ['    Line       User       Host(s)              Idle       Location', `*  0 con 0                idle                 00:00:00`, '', '  Interface    User               Mode         Idle     Peer Address']);
cmd('ue', 'ping <IP>', c => ping(c.s, c.args[0]));
cmd('ue', 'traceroute <IP>', c => trace(c.s, c.args[0]), 'r');
cmd('e', 'copy running-config startup-config', c => { c.s.pending = { kind: 'copy' }; return []; });
cmd('e', 'write memory', c => save(c.s));
cmd('e', 'write', c => save(c.s));
cmd('e', 'write erase', c => { c.s.pending = { kind: 'erase' }; return []; });
cmd('e', 'erase startup-config', c => { c.s.pending = { kind: 'erase' }; return []; });
cmd('e', 'reload', c => { c.s.pending = { kind: c.s.dev.dirty ? 'reload-save' : 'reload' }; return []; });
// global configuration
cmd('c', 'hostname <WORD>', c => { const h = c.args[0]; if (!/^[A-Za-z][\w-]{0,62}$/.test(h)) return ['% Hostname contains one or more illegal characters.']; c.s.dev.hostname = h; });
cmd('c', 'no hostname', c => { c.s.dev.hostname = c.s.dev.kind === 'router' ? 'Router' : c.s.dev.kind === 'switch' ? 'Switch' : 'ap'; });
cmd('c', 'enable secret <LINE>', c => setSecret(c.s, c.args[0]));
cmd('c', 'enable secret 0 <LINE>', c => setSecret(c.s, c.args[0]));
cmd('c', 'enable algorithm-type scrypt secret <LINE>', c => setSecret(c.s, c.args[0]));
cmd('c', 'no enable secret', c => { c.s.dev.secret = ''; });
cmd('c', 'enable password <LINE>', c => { const d = c.s.dev; if (tooShort(d, c.args[0])) return minLenErr(d); d.enablePass = c.args[0]; if (d.secret && d.secret === hashOf(c.args[0])) return ['The enable password you have chosen is the same as your enable secret.', 'This is not recommended.  Re-enter the enable password.']; });
cmd('c', 'no enable password', c => { c.s.dev.enablePass = ''; });
cmd('c', 'service password-encryption', c => { c.s.dev.pwEnc = true; });
cmd('c', 'no service password-encryption', c => { c.s.dev.pwEnc = false; });
for (const p of ['username <WORD> secret <LINE>', 'username <WORD> privilege <N:0-15> secret <LINE>', 'username <WORD> password <LINE>', 'username <WORD> privilege <N:0-15> password <LINE>'])
  cmd('c', p, c => { const d = c.s.dev; const priv = p.includes('privilege') ? +c.args[1] : 1, pw = c.args[c.args.length - 1], type = p.includes('secret') ? 'secret' : 'password';
    if (tooShort(d, pw)) return minLenErr(d); d.users = d.users.filter(u => u.name !== c.args[0]); d.users.push({ name: c.args[0], priv, secret: type === 'secret' ? hashOf(pw) : pw, type }); });
cmd('c', 'no username <WORD>', c => { c.s.dev.users = c.s.dev.users.filter(u => u.name !== c.args[0]); });
cmd('c', 'ip domain name <WORD>', c => { c.s.dev.domain = c.args[0]; });
cmd('c', 'ip domain-name <WORD>', c => { c.s.dev.domain = c.args[0]; });
cmd('c', 'no ip domain name', c => { c.s.dev.domain = ''; });
cmd('c', 'no ip domain-lookup', c => { c.s.dev.lookup = false; });
cmd('c', 'no ip domain lookup', c => { c.s.dev.lookup = false; });
cmd('c', 'ip domain-lookup', c => { c.s.dev.lookup = true; });
cmd('c', 'ip domain lookup', c => { c.s.dev.lookup = true; });
cmd('c', 'crypto key generate rsa', c => { const e = rsaPre(c.s.dev); if (e) return e; c.s.pending = { kind: 'rsa' }; return [`The name for the keys will be: ${c.s.dev.hostname}.${c.s.dev.domain}`, 'Choose the size of the key modulus in the range of 512 to 4096 for your', '  General Purpose Keys. Choosing a key modulus greater than 512 may take', '  a few minutes.', '']; });
for (const p of ['crypto key generate rsa modulus <N:512-4096>', 'crypto key generate rsa general-keys modulus <N:512-4096>'])
  cmd('c', p, c => { const e = rsaPre(c.s.dev); if (e) return e; return [`The name for the keys will be: ${c.s.dev.hostname}.${c.s.dev.domain}`, '', ...genRsa(c.s, +c.args[0])]; });
cmd('c', 'crypto key zeroize rsa', c => { c.s.dev.rsa = 0; c.s.dev.sshVer = 0; return [stamp() + ': %SSH-5-DISABLED: SSH 2.0 has been disabled']; });
cmd('c', 'ip ssh version <N:1-2>', c => { if (!c.s.dev.rsa) return ['Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).']; c.s.dev.sshVer = +c.args[0]; });
cmd('c', 'ip ssh time-out <N:1-120>', () => {});
cmd('c', 'ip ssh authentication-retries <N:0-5>', () => {});
cmd('c', 'banner motd <LINE>', c => banner(c.s, c.args[0]));
cmd('c', 'no banner motd', c => { c.s.dev.banner = ''; });
cmd('cvils', 'interface <IF>', c => { const n = c.args[0]; if (!c.s.dev.ifs.some(i => i.name === n)) c.s.dev.ifs.push(iface(n, { shut: false })); c.s.sel = [n]; c.s.range = false; c.s.mode = 'if'; });
cmd('cvils', 'interface range <IFR>', c => { const names = expandRange(c.s.dev, c.args[0]); if (!names) return [`% Command rejected: Bad interface range`]; c.s.sel = names; c.s.range = true; c.s.mode = 'if'; }, 's');
cmd('c', 'no interface <IF>', c => { const n = c.args[0]; if (!/^(Vlan|Loopback)/.test(n) || n === 'Vlan1') return ['% Removal of physical interfaces is not permitted']; c.s.dev.ifs = c.s.dev.ifs.filter(i => i.name !== n); }, 'rs');
cmd('cvil', 'vlan <VL>', c => { const ids = vlanList(c.args[0]); if (!ids) return ['% Bad VLAN list']; for (const id of ids) addVlan(c.s.dev, id); if (ids.length === 1) { c.s.vlanSel = ids[0]; c.s.mode = 'vlan'; } else c.s.mode = 'config'; }, 's');
cmd('c', 'no vlan <VL>', c => { const ids = vlanList(c.args[0]) || []; c.s.dev.vlans = c.s.dev.vlans.filter(v => !ids.includes(v.id)); }, 's');
cmd('cvil', 'line console <N:0-0>', c => { c.s.lineSel = 'con'; c.s.mode = 'line'; });
cmd('cvil', 'line vty <N:0-15> <N:0-15>', c => { c.s.lineSel = 'vty'; c.s.mode = 'line'; });
cmd('cvil', 'line vty <N:0-15>', c => { c.s.lineSel = 'vty'; c.s.mode = 'line'; });
cmd('c', 'ip route <IP> <IP> <IP>', c => { const [n, m, h] = c.args; if ((ip2n(n) & ~ip2n(m)) >>> 0) return ['%Inconsistent address and mask']; const d = c.s.dev; d.routes = d.routes.filter(r => !(r.net === n && r.mask === m)); d.routes.push({ net: n, mask: m, hop: h }); }, 'r');
cmd('c', 'no ip route <IP> <IP> <IP>', c => { const [n, m] = c.args; c.s.dev.routes = c.s.dev.routes.filter(r => !(r.net === n && r.mask === m)); }, 'r');
cmd('c', 'ip default-gateway <IP>', c => { c.s.dev.gw = c.args[0]; }, 'sa');
cmd('c', 'no ip default-gateway', c => { c.s.dev.gw = ''; }, 'sa');
for (const act of ['permit', 'deny']) {
  cmd('c', `access-list <N:1-99> ${act} <IP> <IP>`, c => aclAdd(c.s.dev, c.args[0], `${act} ${c.args[1]}, wildcard bits ${c.args[2]}`, `${act} ${c.args[1]} ${c.args[2]}`));
  cmd('c', `access-list <N:1-99> ${act} host <IP>`, c => aclAdd(c.s.dev, c.args[0], `${act} ${c.args[1]}`, `${act} host ${c.args[1]}`));
  cmd('c', `access-list <N:1-99> ${act} <IP>`, c => aclAdd(c.s.dev, c.args[0], `${act} ${c.args[1]}`, `${act} ${c.args[1]}`));
  cmd('c', `access-list <N:1-99> ${act} any`, c => aclAdd(c.s.dev, c.args[0], `${act} any`, `${act} any`));
  cmd('c', `access-list <N:100-199> ${act} <LINE>`, c => aclAdd(c.s.dev, c.args[0], `${act} ${c.args[1]}`, `${act} ${c.args[1]}`));
}
cmd('c', 'no access-list <N:1-199>', c => { delete c.s.dev.acls[c.args[0]]; });
cmd('c', 'ip http server', c => { c.s.dev.http = true; });
cmd('c', 'no ip http server', c => { c.s.dev.http = false; });
cmd('c', 'ip http secure-server', c => { c.s.dev.https = true; });
cmd('c', 'no ip http secure-server', c => { c.s.dev.https = false; });
cmd('c', 'cdp run', c => { c.s.dev.cdp = true; });
cmd('c', 'no cdp run', c => { c.s.dev.cdp = false; });
cmd('c', 'security passwords min-length <N:0-16>', c => { c.s.dev.minLen = +c.args[0]; });
cmd('c', 'login block-for <N:1-65535> attempts <N:1-65535> within <N:1-65535>', c => { c.s.dev.blockFor = `${c.args[0]} attempts ${c.args[1]} within ${c.args[2]}`; });
cmd('c', 'no login block-for', c => { c.s.dev.blockFor = ''; });
cmd('c', 'ip dhcp snooping', c => { c.s.dev.snoop = true; }, 's');
cmd('c', 'no ip dhcp snooping', c => { c.s.dev.snoop = false; }, 's');
cmd('c', 'ip dhcp snooping vlan <VL>', c => { if (!vlanList(c.args[0])) return ['% Bad VLAN list']; c.s.dev.snoopVlans = c.args[0]; }, 's');
cmd('c', 'spanning-tree mode rapid-pvst', c => { c.s.dev.stp = 'rapid-pvst'; }, 's');
cmd('c', 'spanning-tree mode pvst', c => { c.s.dev.stp = ''; }, 's');
cmd('c', 'ntp server <IP>', c => { if (!c.s.dev.ntp.includes(c.args[0])) c.s.dev.ntp.push(c.args[0]); });
cmd('c', 'logging host <IP>', c => { if (!c.s.dev.logHosts.includes(c.args[0])) c.s.dev.logHosts.push(c.args[0]); });
cmd('c', 'logging <IP>', c => { if (!c.s.dev.logHosts.includes(c.args[0])) c.s.dev.logHosts.push(c.args[0]); });
cmd('cvils', 'dot11 ssid <WORD>', c => { const d = c.s.dev; d.ssids[c.args[0]] = d.ssids[c.args[0]] || { auth: '', km: '', psk: '', guest: false, vlan: 0 }; c.s.ssidSel = c.args[0]; c.s.mode = 'ssid'; }, 'a');
cmd('c', 'no dot11 ssid <WORD>', c => { const d = c.s.dev; if (!d.ssids[c.args[0]]) return [`% SSID ${c.args[0]} not found`]; delete d.ssids[c.args[0]]; for (const i of d.ifs) i.ssids = i.ssids.filter(x => x !== c.args[0]); }, 'a');
// interface configuration
const onIf = (c: Ctx, f: (i: Iface, d: Dev) => string[] | void) => { const out: string[] = []; for (const n of c.s.sel) { const i = c.s.dev.ifs.find(x => x.name === n); if (i) { const r = f(i, c.s.dev); if (r) out.push(...r); } } return out; };
const phys = (s: IOS) => s.sel.every(n => !/^(Vlan|BVI|Loopback)/.test(n));
const l2 = (s: IOS) => s.dev.kind === 'switch' && s.sel.every(n => /Ethernet/.test(n));
const l3 = (s: IOS) => s.dev.kind !== 'switch' || s.sel.every(n => /^(Vlan|Loopback)/.test(n));
const radio = (s: IOS) => s.sel.every(n => n.startsWith('Dot11Radio'));
cmd('i', 'description <LINE>', c => onIf(c, i => { i.desc = c.args[0]; }));
cmd('i', 'no description', c => onIf(c, i => { i.desc = ''; }));
cmd('i', 'ip address <IP> <IP>', c => { const [a, m] = c.args; if (!/^1*0*$/.test(ip2n(m).toString(2).padStart(32, '0'))) return ['% Bad mask ' + m + ' for address ' + a];
  if (netOf(a, m) === a && maskBits(m) < 31) return ['Bad mask /' + maskBits(m) + ' for address ' + a];
  const clash = c.s.dev.ifs.find(i => !c.s.sel.includes(i.name) && i.ip && sameNet(i.ip, a, m)); if (clash) return [`% ${netOf(a, m)} overlaps with ${clash.name}`];
  return onIf(c, i => { i.ip = a; i.mask = m; }); }, 'rsa', l3);
cmd('i', 'no ip address', c => onIf(c, i => { i.ip = ''; i.mask = ''; }), 'rsa', l3);
cmd('i', 'shutdown', c => onIf(c, i => { const was = up(i); i.shut = true; i.errdis = false; return was || !i.link ? [`${stamp()}: %LINK-5-CHANGED: Interface ${i.name}, changed state to administratively down`, ...(was ? [`${stamp()}: %LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to down`] : [])] : []; }));
cmd('i', 'no shutdown', c => onIf(c, (i, d) => { if (!i.shut && !i.errdis) return; i.shut = false; i.errdis = false; if (/^(Vlan|BVI|Loopback)/.test(i.name)) return [`${stamp()}: %LINK-3-UPDOWN: Interface ${i.name}, changed state to up`, `${stamp()}: %LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to up`];
  if (i.name.startsWith('Dot11Radio')) return [`${stamp()}: %LINK-6-UPDOWN: Interface ${i.name}, changed state to up`]; if (!i.link) return []; void d;
  return [`${stamp()}: %LINK-3-UPDOWN: Interface ${i.name}, changed state to up`, `${stamp()}: %LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to up`]; }));
cmd('i', 'switchport', () => {}, 's', l2);
cmd('i', 'switchport mode access', c => onIf(c, i => { i.mode = 'access'; }), 's', l2);
cmd('i', 'switchport mode trunk', c => onIf(c, i => { i.mode = 'trunk'; }), 's', l2);
cmd('i', 'no switchport mode', c => onIf(c, i => { i.mode = ''; }), 's', l2);
cmd('i', 'switchport access vlan <N:1-4094>', c => { const id = +c.args[0], out: string[] = []; if (!c.s.dev.vlans.some(v => v.id === id) && id !== 1) { out.push('% Access VLAN does not exist. Creating vlan ' + id); addVlan(c.s.dev, id); }
  return [...out, ...onIf(c, i => { i.vlan = id; })]; }, 's', l2);
cmd('i', 'no switchport access vlan', c => onIf(c, i => { i.vlan = 1; }), 's', l2);
cmd('i', 'switchport trunk native vlan <N:1-4094>', c => onIf(c, i => { i.native = +c.args[0]; }), 's', l2);
cmd('i', 'switchport trunk allowed vlan <VL>', c => { if (!vlanList(c.args[0])) return ['% Bad VLAN list']; return onIf(c, i => { i.allowed = c.args[0]; }); }, 's', l2);
cmd('i', 'switchport trunk allowed vlan add <VL>', c => { if (!vlanList(c.args[0])) return ['% Bad VLAN list']; return onIf(c, i => { i.allowed = i.allowed === 'all' ? 'all' : compactVl([...(vlanList(i.allowed) || []), ...vlanList(c.args[0])!]); }); }, 's', l2);
cmd('i', 'switchport nonegotiate', c => { if (c.s.sel.some(n => (c.s.dev.ifs.find(i => i.name === n)?.mode || '') === '')) return ['Command rejected: Conflict between \'nonegotiate\' and \'dynamic\' status.']; return onIf(c, i => { i.nonego = true; }); }, 's', l2);
cmd('i', 'switchport port-security', c => { const bad = c.s.sel.find(n => (c.s.dev.ifs.find(i => i.name === n)?.mode || '') !== 'access'); if (bad) return [`Command rejected: ${bad} is a dynamic port.`]; return onIf(c, i => { i.ps = true; }); }, 's', l2);
cmd('i', 'no switchport port-security', c => onIf(c, i => { i.ps = false; }), 's', l2);
cmd('i', 'switchport port-security maximum <N:1-8192>', c => onIf(c, i => { i.psMax = +c.args[0]; }), 's', l2);
for (const v of ['shutdown', 'restrict', 'protect']) cmd('i', `switchport port-security violation ${v}`, c => onIf(c, i => { i.psViol = v as Iface['psViol']; }), 's', l2);
cmd('i', 'switchport port-security mac-address sticky', c => onIf(c, i => { i.psSticky = true; }), 's', l2);
cmd('i', 'spanning-tree portfast', c => [...onIf(c, i => { i.portfast = true; }), '%Warning: portfast should only be enabled on ports connected to a single', ' host. Connecting hubs, concentrators, switches, bridges, etc... to this', ' interface  when portfast is enabled, can cause temporary bridging loops.', ' Use with CAUTION'], 's', l2);
cmd('i', 'no spanning-tree portfast', c => onIf(c, i => { i.portfast = false; }), 's', l2);
cmd('i', 'spanning-tree bpduguard enable', c => onIf(c, i => { i.bpdu = true; }), 's', l2);
cmd('i', 'no spanning-tree bpduguard', c => onIf(c, i => { i.bpdu = false; }), 's', l2);
cmd('i', 'ip dhcp snooping trust', c => onIf(c, i => { i.trust = true; }), 's', l2);
cmd('i', 'no ip dhcp snooping trust', c => onIf(c, i => { i.trust = false; }), 's', l2);
cmd('i', 'power inline auto', c => onIf(c, i => { i.poe = true; }), 's', l2);
cmd('i', 'power inline never', c => onIf(c, i => { i.poe = false; }), 's', l2);
cmd('i', 'cdp enable', c => onIf(c, i => { i.cdp = true; }), 'rsa', phys);
cmd('i', 'no cdp enable', c => onIf(c, i => { i.cdp = false; }), 'rsa', phys);
cmd('i', 'ip access-group <WORD> in', c => onIf(c, i => { i.aclIn = c.args[0]; }), 'rs', l3);
cmd('i', 'ip access-group <WORD> out', c => onIf(c, i => { i.aclOut = c.args[0]; }), 'rs', l3);
cmd('i', 'no ip access-group <WORD> in', c => onIf(c, i => { i.aclIn = ''; }), 'rs', l3);
cmd('i', 'ip nat inside', c => onIf(c, i => { i.nat = 'inside'; }), 'r');
cmd('i', 'ip nat outside', c => onIf(c, i => { i.nat = 'outside'; }), 'r');
for (const s of ['10', '100', '1000', 'auto']) cmd('i', 'speed ' + s, () => {}, 'rsa', phys);
for (const s of ['full', 'half', 'auto']) cmd('i', 'duplex ' + s, () => {}, 'rsa', phys);
cmd('i', 'encryption mode ciphers aes-ccm', c => onIf(c, i => { i.cipher = 'aes-ccm'; }), 'a', radio);
cmd('i', 'encryption mode ciphers aes-ccm tkip', c => onIf(c, i => { i.cipher = 'aes-ccm tkip'; }), 'a', radio);
cmd('i', 'encryption mode ciphers tkip', c => onIf(c, i => { i.cipher = 'tkip'; }), 'a', radio);
cmd('i', 'no encryption mode ciphers', c => onIf(c, i => { i.cipher = ''; }), 'a', radio);
cmd('i', 'ssid <WORD>', c => { const d = c.s.dev; if (!d.ssids[c.args[0]]) return [`% SSID ${c.args[0]} is not configured. Use "dot11 ssid ${c.args[0]}" first.`];
  return onIf(c, i => { if (!i.ssids.includes(c.args[0])) i.ssids.push(c.args[0]); }); }, 'a', radio);
cmd('i', 'no ssid <WORD>', c => onIf(c, i => { i.ssids = i.ssids.filter(x => x !== c.args[0]); }), 'a', radio);
cmd('i', 'channel <N:1-165>', c => onIf(c, i => { i.channel = c.args[0]; }), 'a', radio);
cmd('i', 'channel least-congested', c => onIf(c, i => { i.channel = 'least-congested'; }), 'a', radio);
cmd('i', 'station-role root', () => {}, 'a', radio);
// vlan, line and ssid modes
cmd('v', 'name <WORD>', c => { const v = c.s.dev.vlans.find(x => x.id === c.s.vlanSel); if (v) v.name = c.args[0]; }, 's');
cmd('v', 'no name', c => { const v = c.s.dev.vlans.find(x => x.id === c.s.vlanSel); if (v) v.name = 'VLAN' + String(v.id).padStart(4, '0'); }, 's');
const ln = (s: IOS) => s.lineSel === 'con' ? s.dev.con : s.dev.vty;
cmd('l', 'password <LINE>', c => { if (tooShort(c.s.dev, c.args[0])) return minLenErr(c.s.dev); ln(c.s).pass = c.args[0]; });
cmd('l', 'no password', c => { ln(c.s).pass = ''; });
cmd('l', 'login', c => { const l = ln(c.s); l.login = 'login'; if (!l.pass) return ['% Login disabled on line ' + (c.s.lineSel === 'con' ? 0 : 1) + ', until \'password\' is set']; });
cmd('l', 'login local', c => { ln(c.s).login = 'local'; });
cmd('l', 'no login', c => { ln(c.s).login = ''; });
for (const t of ['ssh', 'telnet', 'none', 'all', 'ssh telnet', 'telnet ssh']) cmd('l', 'transport input ' + t, c => { if (c.s.lineSel === 'con') return ['% Invalid input detected: transport input applies to vty lines']; ln(c.s).transport = t === 'all' ? 'all' : t; });
cmd('l', 'exec-timeout <N:0-35791>', c => { ln(c.s).timeout = c.args[0] + ' 0'; });
cmd('l', 'exec-timeout <N:0-35791> <N:0-2147483>', c => { ln(c.s).timeout = c.args[0] + ' ' + c.args[1]; });
cmd('l', 'access-class <WORD> in', c => { if (c.s.lineSel === 'con') return ['% access-class applies to vty lines']; ln(c.s).acl = c.args[0]; });
cmd('l', 'no access-class <WORD> in', c => { ln(c.s).acl = ''; });
cmd('l', 'logging synchronous', c => { ln(c.s).sync = true; });
const ss = (s: IOS) => s.dev.ssids[s.ssidSel];
cmd('s', 'authentication open', c => { ss(c.s).auth = 'open'; }, 'a');
cmd('s', 'authentication key-management wpa', c => { ss(c.s).km = 'wpa'; }, 'a');
cmd('s', 'authentication key-management wpa version 2', c => { ss(c.s).km = 'wpa version 2'; }, 'a');
cmd('s', 'no authentication key-management', c => { ss(c.s).km = ''; }, 'a');
cmd('s', 'wpa-psk ascii <LINE>', c => wpaPsk(c.s, c.args[0]), 'a');
cmd('s', 'wpa-psk ascii 0 <LINE>', c => wpaPsk(c.s, c.args[0]), 'a');
cmd('s', 'guest-mode', c => { ss(c.s).guest = true; }, 'a');
cmd('s', 'no guest-mode', c => { ss(c.s).guest = false; }, 'a');
cmd('s', 'vlan <N:1-4094>', c => { ss(c.s).vlan = +c.args[0]; }, 'a');
cmd('cvils', 'do <LINE>', c => { const r = c.s.exec(c.args[0], 'exec'); return r; });

/* ------------------------------------------------------------------ grammar matching */
type Node = { k: Map<string, Node>; p: [string, Node][]; ends: Entry[] };
const nodeOf = (): Node => ({ k: new Map(), p: [], ends: [] });
const tries = new Map<string, Node>();
function trie(mode: Mode, kind: Kind): Node {
  const key = mode + kind; let root = tries.get(key); if (root) return root; root = nodeOf();
  const mc = mode === 'user' ? 'u' : mode === 'exec' ? 'e' : mode === 'config' ? 'c' : mode === 'if' ? 'i' : mode === 'vlan' ? 'v' : mode === 'line' ? 'l' : 's';
  for (const e of E) { if (!e.modes.includes(mc) || !e.kinds.includes(kind[0])) continue; let n = root;
    for (const t of e.pat) { if (t.startsWith('<')) { let c = n.p.find(x => x[0] === t); if (!c) { c = [t, nodeOf()]; n.p.push(c); } n = c[1]; } else { if (!n.k.has(t)) n.k.set(t, nodeOf()); n = n.k.get(t)!; } }
    n.ends.push(e); }
  tries.set(key, root); return root;
}
type Tok = { t: string; at: number };
const toks = (s: string): Tok[] => { const out: Tok[] = []; const re = /\S+/g; let m; while ((m = re.exec(s))) out.push({ t: m[0], at: m.index }); return out; };
const IFHELP: Record<string, string> = { GigabitEthernet: 'GigabitEthernet IEEE 802.3z', TenGigabitEthernet: 'Ten Gigabit Ethernet', Vlan: 'Catalyst Vlans', Loopback: 'Loopback interface', Dot11Radio: 'IEEE 802.11 radio interface', BVI: 'Bridge-Group Virtual Interface' };
const IFTYPES: Record<Kind, string[]> = { router: ['GigabitEthernet', 'Loopback'], switch: ['GigabitEthernet', 'TenGigabitEthernet', 'Vlan'], ap: ['Dot11Radio', 'GigabitEthernet', 'BVI'] };
/** Parse an interface name from one or two tokens ("g1/0/1", "gi 1/0/1", "GigabitEthernet1/0/1", "vlan 99"). */
function parseIf(s: IOS, ts: Tok[], i: number): { name: string; used: number } | null {
  const m = /^([a-z]+(?:11[a-z]*)?)([\d/.]*)$/i.exec(ts[i].t); if (!m) return null; const types = IFTYPES[s.dev.kind].filter(t => t.toLowerCase().startsWith(m[1].toLowerCase()));
  if (types.length !== 1) return null; let num = m[2], used = 1; if (!num && ts[i + 1] && /^[\d/.]+$/.test(ts[i + 1].t)) { num = ts[i + 1].t; used = 2; } if (!num) return null;
  const name = types[0] + num; if (s.dev.ifs.some(x => x.name === name)) return { name, used };
  if (/^(Vlan|Loopback)$/.test(types[0]) && /^\d+$/.test(num) && +num >= 1 && +num <= (types[0] === 'Vlan' ? 4094 : 2147483647)) return { name, used }; return null; }
function accepts(s: IOS, type: string, ts: Tok[], i: number, raw: string): { val: string; used: number } | null {
  const t = ts[i].t;
  if (type === '<WORD>') return { val: t, used: 1 };
  if (type === '<LINE>' || type === '<IFR>') return { val: raw.slice(ts[i].at), used: ts.length - i };
  if (type === '<IP>') return isIp(t) ? { val: t, used: 1 } : null;
  if (type === '<VL>') return /^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(t) ? { val: t, used: 1 } : null;
  if (type === '<IF>') { const r = parseIf(s, ts, i); return r ? { val: r.name, used: r.used } : null; }
  const m = /^<N:(\d+)-(\d+)>$/.exec(type); if (m) return /^\d+$/.test(t) && +t >= +m[1] && +t <= +m[2] ? { val: t, used: 1 } : null;
  return null; }
type Match = { ok: true; e: Entry; args: string[] } | { ok: false; why: 'invalid' | 'ambiguous' | 'incomplete'; at: number; tok?: string };
function match(s: IOS, mode: Mode, raw: string): Match {
  const ts = toks(raw); let n = trie(mode, s.dev.kind); const args: string[] = [];
  for (let i = 0; i < ts.length;) {
    const tl = ts[i].t.toLowerCase(); const ex = n.k.get(tl);
    if (ex) { n = ex; i++; continue; }
    const kw = [...n.k.keys()].filter(k => k.startsWith(tl));
    const pm = n.p.map(([ty, ch]) => [accepts(s, ty, ts, i, raw), ch, ty] as const).filter(x => x[0]);
    if (kw.length === 1 && !(pm.length && pm.some(x => x[2] !== '<WORD>' && x[2] !== '<LINE>'))) { n = n.k.get(kw[0])!; i++; continue; }
    if (kw.length > 1) return { ok: false, why: 'ambiguous', at: ts[i].at, tok: ts.slice(0, i + 1).map(x => x.t).join(' ') };
    if (pm.length) { const [a, ch] = pm[0]; args.push(a!.val); n = ch; i += a!.used; continue; }
    return { ok: false, why: 'invalid', at: ts[i].at };
  }
  const e = n.ends.find(x => !x.pred || x.pred(s)); if (e) return { ok: true, e, args };
  if (n.ends.length) return { ok: false, why: 'invalid', at: ts.length ? ts[0].at : 0 };
  return { ok: false, why: 'incomplete', at: raw.length };
}

/* ------------------------------------------------------------------ the session */
type Pending = { kind: 'enable'; tries: number } | { kind: 'copy' } | { kind: 'erase' } | { kind: 'reload' } | { kind: 'reload-save' } | { kind: 'rsa' } | { kind: 'banner'; delim: string; text: string[] } | { kind: 'press' };
export class IOS {
  dev: Dev; startup = ''; mode: Mode = 'user'; sel: string[] = []; range = false; vlanSel = 1; lineSel: 'con' | 'vty' = 'con'; ssidSel = '';
  pending: Pending | null = null; history: string[] = []; loggedOut = false; onChange: () => void = () => {};
  constructor(kind: Kind, saved?: { run?: Dev; start?: string }) {
    this.dev = saved?.run ? { ...factory(kind), ...saved.run } : factory(kind);
    this.startup = saved?.start ?? JSON.stringify(factory(kind));
  }
  get secretInput(): boolean { return this.pending?.kind === 'enable'; }
  prompt(): string { const p = this.pending; if (p) { if (p.kind === 'enable') return 'Password: '; if (p.kind === 'copy') return 'Destination filename [startup-config]? ';
      if (p.kind === 'erase') return 'Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]'; if (p.kind === 'reload') return 'Proceed with reload? [confirm]';
      if (p.kind === 'reload-save') return 'System configuration has been modified. Save? [yes/no]: '; if (p.kind === 'rsa') return 'How many bits in the modulus [2048]: '; if (p.kind === 'press') return ''; return ''; }
    const h = this.dev.hostname; return ({ user: h + '>', exec: h + '#', config: h + '(config)#', if: h + (this.range ? '(config-if-range)#' : '(config-if)#'), vlan: h + '(config-vlan)#', line: h + '(config-line)#', ssid: h + '(config-ssid)#' })[this.mode]; }
  /** Run one line typed at the prompt; returns output lines. */
  input(raw: string): string[] {
    if (this.loggedOut) { this.loggedOut = false; this.mode = 'user'; return this.dev.banner ? ['', ...this.dev.banner.split('\n'), ''] : ['']; }
    if (this.pending) return this.answer(raw);
    const line = raw.replace(/\s+$/, ''); if (!line.trim()) return [];
    this.history.push(line); if (this.history.length > 50) this.history.shift();
    const out = this.exec(line, this.mode); if (this.mode !== 'user' && this.mode !== 'exec') this.dev.dirty = true;
    this.onChange(); return out; }
  exec(line: string, mode: Mode): string[] {
    const [body, pipe] = splitPipe(line);
    let m = match(this, mode, body);
    const inSub = mode !== 'config' && mode !== 'user' && mode !== 'exec';
    if (!m.ok && inSub && m.why !== 'ambiguous') { const g = match(this, 'config', body); if (g.ok) { this.mode = 'config'; m = g; } }
    if (!m.ok) {
      if (m.why === 'ambiguous') return [`% Ambiguous command:  "${m.tok}"`];
      if (m.why === 'incomplete') return ['% Incomplete command.', ''];
      if ((mode === 'user' || mode === 'exec') && toks(body).length === 1 && m.at === 0) return this.dev.lookup ? [`Translating "${body.trim()}"...domain server (255.255.255.255)`, '% Unknown command or computer name, or unable to find computer address'] : ['% Unknown command or computer name, or unable to find computer address'];
      const pl = mode === this.mode ? this.prompt().length : 0; return [' '.repeat(pl + m.at) + '^', "% Invalid input detected at '^' marker.", ''];
    }
    const r = m.e.run({ s: this, args: m.args }) || []; return pipe ? filter(r, pipe) : r; }
  answer(raw: string): string[] { const p = this.pending!, a = raw.trim();
    if (p.kind === 'enable') { const d = this.dev; const ok = d.secret ? hashOf(a) === d.secret : a === d.enablePass;
      if (ok) { this.pending = null; this.mode = 'exec'; return []; } p.tries++; if (p.tries >= 3) { this.pending = null; return ['% Bad secrets', '']; } return []; }
    this.pending = null;
    if (p.kind === 'copy') return a && a !== 'startup-config' ? ['%Error opening ' + a + ' (Permission denied)'] : save(this);
    if (p.kind === 'erase') { if (a && !/^y/i.test(a)) return []; this.startup = JSON.stringify(factory(this.dev.kind)); return ['[OK]', 'Erase of nvram: complete', stamp() + ': %SYS-7-NV_BLOCK_INIT: Initialized the geometry of nvram']; }
    if (p.kind === 'reload-save') { if (/^y/i.test(a)) save(this); else if (!/^n/i.test(a)) { this.pending = p; return ['% Please answer \'yes\' or \'no\'.']; } this.pending = { kind: 'reload' }; return []; }
    if (p.kind === 'reload') { if (a && !/^y/i.test(a)) return []; return this.reboot(); }
    if (p.kind === 'rsa') { const n = a ? +a : 2048; if (!(n >= 512 && n <= 4096)) { this.pending = p; return ['% You must specify a number in the range of 512 to 4096.']; } return genRsa(this, n); }
    if (p.kind === 'banner') { const at = raw.indexOf(p.delim); if (at < 0) { p.text.push(raw); this.pending = p; return []; } p.text.push(raw.slice(0, at)); this.dev.banner = p.text.join('\n').replace(/^\n+|\n+$/g, ''); this.dev.dirty = true; this.onChange(); return []; }
    return []; }
  reboot(): string[] { const st = JSON.parse(this.startup) as Dev; this.dev = { ...factory(this.dev.kind), ...st, dirty: false }; this.mode = 'user'; this.onChange();
    return ['', stamp() + ': %SYS-5-RELOAD: Reload requested by console. Reload Reason: Reload Command.', '', 'Initializing hardware ...', 'Loading the startup configuration ...', '',
      ...(this.dev.banner ? this.dev.banner.split('\n') : []), '', 'Press RETURN to get started!', '']; }
  /** "?" help for the current buffer. */
  help(raw: string): string[] {
    const ts = toks(raw), partial = !/\s$/.test(raw) && ts.length > 0; const head = partial ? raw.slice(0, ts[ts.length - 1].at) : raw;
    const modes: Mode[] = [this.mode, ...((this.mode !== 'config' && this.mode !== 'user' && this.mode !== 'exec') ? ['config' as Mode] : [])];
    const rows: [string, string][] = []; let cr = false;
    for (const mode of modes) { const n = walk(this, mode, head); if (!n) continue;
      if (partial) { const p = ts[ts.length - 1].t.toLowerCase(); for (const k of n.k.keys()) if (k.startsWith(p) && !rows.some(r => r[0] === k)) rows.push([k, '']); continue; }
      for (const [k] of n.k) if (!rows.some(r => r[0] === k)) rows.push([k, HELP[k] || '']);
      for (const [ty] of n.p) { if (ty === '<IF>') for (const t of IFTYPES[this.dev.kind]) rows.push([t, IFHELP[t] || '']); else rows.push([paramName(ty, this.dev.kind), paramHelp(ty)]); } if (n.ends.some(x => !x.pred || x.pred(this))) cr = true; if (mode === this.mode && head.trim()) break; }
    if (!rows.length && !cr) return ['% Unrecognized command'];
    if (partial) return [rows.map(r => r[0]).sort().join('  ')];
    rows.sort((a, b) => a[0].localeCompare(b[0])); const w = Math.max(...rows.map(r => r[0].length), 4) + 2;
    return [...rows.map(([k, h]) => '  ' + pad(k, w) + h), ...(cr ? ['  <cr>'] : [])]; }
  /** Tab completion: finish a unique keyword prefix. */
  complete(raw: string): string { const ts = toks(raw); if (!ts.length || /\s$/.test(raw)) return raw; const last = ts[ts.length - 1], head = raw.slice(0, last.at);
    const n = walk(this, this.mode, head) || (this.mode !== 'user' && this.mode !== 'exec' ? walk(this, 'config', head) : null); if (!n) return raw;
    const c = [...n.k.keys()].filter(k => k.startsWith(last.t.toLowerCase())); return c.length === 1 ? head + c[0] + ' ' : raw; }
  /** Persistable state. */
  state(): { run: Dev; start: string } { return { run: this.dev, start: this.startup }; }
}
function walk(s: IOS, mode: Mode, head: string): Node | null { const ts = toks(head); let n = trie(mode, s.dev.kind);
  for (let i = 0; i < ts.length;) { const tl = ts[i].t.toLowerCase(); const ex = n.k.get(tl); if (ex) { n = ex; i++; continue; }
    const kw = [...n.k.keys()].filter(k => k.startsWith(tl)); if (kw.length === 1) { n = n.k.get(kw[0])!; i++; continue; }
    const pm = n.p.map(([ty, ch]) => [accepts(s, ty, ts, i, head), ch] as const).find(x => x[0]); if (pm) { n = pm[1]; i += pm[0]!.used; continue; } return null; } return n; }
const paramName = (ty: string, kind: Kind) => ty === '<IP>' ? 'A.B.C.D' : ty === '<IF>' ? IFTYPES[kind].join(' | ') : ty === '<VL>' ? 'WORD' : ty === '<IFR>' ? 'interface range' : ty.startsWith('<N:') ? '<' + ty.slice(3) : ty.slice(1, -1);
const paramHelp = (ty: string) => ty === '<IP>' ? 'IP address or mask' : ty === '<LINE>' ? 'Text' : ty === '<WORD>' ? 'Name' : ty === '<VL>' ? 'VLAN IDs, for example 10,20-30' : ty === '<IF>' ? 'Interface name' : ty === '<IFR>' ? 'For example g1/0/21 - 23 , g1/0/25 - 48' : '';
function splitPipe(l: string): [string, string] { const i = l.indexOf(' | '); return i < 0 ? [l, ''] : [l.slice(0, i), l.slice(i + 3)]; }
function filter(lines: string[], pipe: string): string[] { const m = /^(\S+)\s+(.*)$/.exec(pipe.trim()); if (!m) return ['% Incomplete command.'];
  const op = m[1].toLowerCase(); let re: RegExp; try { re = new RegExp(m[2]); } catch { return ['% Invalid regular expression']; }
  if ('include'.startsWith(op)) return lines.filter(l => re.test(l)); if ('exclude'.startsWith(op)) return lines.filter(l => !re.test(l));
  if ('begin'.startsWith(op)) { const i = lines.findIndex(l => re.test(l)); return i < 0 ? [] : lines.slice(i); }
  if ('section'.startsWith(op)) { const out: string[] = []; let on = false; for (const l of lines) { if (!/^\s/.test(l)) on = re.test(l); if (on) out.push(l); } return out; }
  return ['% Invalid input detected at \'^\' marker.']; }

/* ------------------------------------------------------------------ actions */
const hashOf = (p: string) => type9(p);
const tooShort = (d: Dev, p: string) => d.minLen > 0 && p.length < d.minLen;
const minLenErr = (d: Dev) => [`% Password too short - must be at least ${d.minLen} characters. Password configuration failed`];
function setSecret(s: IOS, p: string): string[] | void { const d = s.dev; if (tooShort(d, p)) return minLenErr(d); d.secret = hashOf(p);
  if (d.enablePass && d.enablePass === p) return ['The enable secret you have chosen is the same as your enable password.', 'This is not recommended.  Re-enter the enable secret.']; }
function rsaPre(d: Dev): string[] | null { if (/^(Router|Switch|ap)$/.test(d.hostname)) return [`% Please define a hostname other than ${d.hostname}.`]; if (!d.domain) return ['% Please define a domain-name first.']; return null; }
function genRsa(s: IOS, n: number): string[] { const d = s.dev; d.rsa = n; if (!d.sshVer) d.sshVer = n >= 768 ? 2 : 1;
  return [`% The key modulus size is ${n} bits`, `% Generating ${n} bit RSA keys, keys will be non-exportable...`, `[OK] (elapsed time was ${Math.max(1, Math.round(n / 1024))} seconds)`, '', `${stamp()}: %SSH-5-ENABLED: SSH ${n >= 768 ? '2.0' : '1.99'} has been enabled`]; }
function banner(s: IOS, rest: string): string[] { const delim = rest[0]; const tail = rest.slice(1); const end = tail.indexOf(delim);
  if (end >= 0) { s.dev.banner = tail.slice(0, end).trim(); return []; } s.pending = { kind: 'banner', delim, text: tail.trim() ? [tail.trim()] : [] };
  return [`Enter TEXT message.  End with the character '${delim}'.`]; }
function wpaPsk(s: IOS, k: string): string[] | void { if (k.length < 8 || k.length > 63) return ['% Invalid ASCII key: must be 8 to 63 characters']; ss(s).psk = k; }
function save(s: IOS): string[] { s.dev.dirty = false; s.startup = JSON.stringify(s.dev); s.onChange(); return ['Building configuration...', '[OK]']; }
function addVlan(d: Dev, id: number) { if (id === 1 || d.vlans.some(v => v.id === id)) return; d.vlans.push({ id, name: 'VLAN' + String(id).padStart(4, '0') }); d.vlans.sort((a, b) => a.id - b.id); }
export function vlanList(s: string): number[] | null { if (!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(s)) return null; const out: number[] = [];
  for (const p of s.split(',')) { const [a, b] = p.split('-').map(Number); for (let i = a; i <= (b ?? a); i++) { if (i < 1 || i > 4094) return null; out.push(i); } } return [...new Set(out)].sort((x, y) => x - y); }
function compactVl(ids: number[]): string { const u = [...new Set(ids)].sort((a, b) => a - b); const out: string[] = []; for (let i = 0; i < u.length;) { let j = i; while (j + 1 < u.length && u[j + 1] === u[j] + 1) j++; out.push(j > i ? `${u[i]}-${u[j]}` : `${u[i]}`); i = j + 1; } return out.join(','); }
/** "g1/0/21 - 23 , g1/0/25 - 48" or "gi1/0/1-20" into full interface names. */
export function expandRange(d: Dev, spec: string): string[] | null { const out: string[] = [];
  for (const part of spec.split(',')) { const m = /^\s*([a-z]+(?:11[a-z]*)?)\s*(\d+\/\d+\/)(\d+)\s*(?:-\s*(\d+))?\s*$/i.exec(part) || /^\s*([a-z]+(?:11[a-z]*)?)\s*()(\d+)\s*(?:-\s*(\d+))?\s*$/i.exec(part); if (!m) return null;
    const types = IFTYPES[d.kind].filter(t => t.toLowerCase().startsWith(m[1].toLowerCase())); if (types.length !== 1) return null;
    const a = +m[3], b = m[4] ? +m[4] : a; if (b < a) return null; for (let i = a; i <= b; i++) { const n = types[0] + m[2] + i; if (!d.ifs.some(x => x.name === n)) return null; out.push(n); } }
  return out.length ? out : null; }
function aclAdd(d: Dev, n: string, show: string, cfg: string): void { (d.acls[n] = d.acls[n] || []).push(cfg); void show; }
const up = (i: Iface) => !i.shut && !i.errdis && (i.link || /^(Vlan|BVI|Loopback)/.test(i.name) || (i.name.startsWith('Dot11Radio')));

/* ------------------------------------------------------------------ show output */
function showVersion(d: Dev): string[] {
  const model = d.kind === 'router' ? 'ISR-class 1RU router (3x GE, 2x NIM slots)' : d.kind === 'switch' ? '48-port PoE+ access switch, 4x 10G SFP+ uplinks' : 'Dual-radio 802.11ac access point (autonomous mode)';
  return [d.kind === 'ap' ? 'Cisco IOS Software, autonomous AP style (CyberHub simulator)' : 'Cisco IOS XE Software style, Version 17.9 (CyberHub simulator)', 'This is a training simulator, not Cisco software.', '',
    `${d.hostname} uptime is 41 days, 3 hours, 12 minutes`, 'System returned to ROM by Reload Command', '', `Model: ${model}`,
    `${d.ifs.filter(i => /Ethernet/.test(i.name)).length} Ethernet interfaces`, '', `Configuration register is 0x2102`]; }
function running(d: Dev): string[] {
  const o: string[] = ['!', 'version 17.9', 'service timestamps debug datetime msec', 'service timestamps log datetime msec'];
  if (d.pwEnc) o.push('service password-encryption'); o.push('!', `hostname ${d.hostname}`, '!');
  const pw = (p: string) => d.pwEnc ? `7 ${type7(p)}` : p;
  if (d.secret) o.push(`enable secret 9 ${d.secret}`); if (d.enablePass) o.push(`enable password ${pw(d.enablePass)}`); o.push('!', 'no aaa new-model');
  if (d.domain) o.push(`ip domain name ${d.domain}`); if (!d.lookup) o.push('no ip domain lookup'); if (d.blockFor) o.push(`login block-for ${d.blockFor}`);
  if (d.snoop && d.snoopVlans) o.push(`ip dhcp snooping vlan ${d.snoopVlans}`); if (d.snoop) o.push('ip dhcp snooping'); o.push('!');
  if (d.minLen) o.push(`security passwords min-length ${d.minLen}`);
  for (const u of d.users) o.push(`username ${u.name}${u.priv !== 1 ? ' privilege ' + u.priv : ''} ${u.type === 'secret' ? 'secret 9 ' + u.secret : 'password ' + pw(u.secret)}`); o.push('!');
  if (d.kind === 'switch') { o.push(`spanning-tree mode ${d.stp || 'pvst'}`, 'spanning-tree extend system-id', '!'); for (const v of d.vlans) o.push(`vlan ${v.id}`, ` name ${v.name}`, '!'); }
  for (const [n, s] of Object.entries(d.ssids)) { o.push(`dot11 ssid ${n}`); if (s.vlan) o.push(`   vlan ${s.vlan}`); if (s.auth) o.push(`   authentication ${s.auth}`); if (s.km) o.push(`   authentication key-management ${s.km}`); if (s.guest) o.push('   guest-mode'); if (s.psk) o.push(`   wpa-psk ascii 7 ${type7(s.psk)}`); o.push('!'); }
  for (const i of d.ifs) o.push(...ifConfig(d, i), '!');
  if (d.gw) o.push(`ip default-gateway ${d.gw}`); o.push(d.http ? 'ip http server' : 'no ip http server', d.https ? 'ip http secure-server' : 'no ip http secure-server');
  for (const r of d.routes) o.push(`ip route ${r.net} ${r.mask} ${r.hop}`); if (d.sshVer) o.push(`ip ssh version ${d.sshVer}`); o.push('!');
  for (const [n, rules] of Object.entries(d.acls)) for (const r of rules) o.push(`access-list ${n} ${r}`); if (Object.keys(d.acls).length) o.push('!');
  if (!d.cdp) o.push('no cdp run', '!'); for (const h of d.logHosts) o.push(`logging host ${h}`);
  if (d.banner) o.push('banner motd ^C', ...d.banner.split('\n'), '^C'); o.push('!');
  const lineCfg = (l: Line, vty: boolean) => { const r: string[] = []; if (l.acl) r.push(` access-class ${l.acl} in`); if (l.timeout) r.push(` exec-timeout ${l.timeout}`); if (l.pass) r.push(` password ${pw(l.pass)}`);
    if (l.sync) r.push(' logging synchronous'); if (l.login === 'local') r.push(' login local'); else if (l.login) r.push(' login'); if (vty) r.push(` transport input ${l.transport || 'none'}`); else r.push(' stopbits 1'); return r; };
  o.push('line con 0', ...lineCfg(d.con, false), 'line vty 0 4', ...lineCfg(d.vty, true), 'line vty 5 15', ...lineCfg(d.vty, true), '!');
  for (const n of d.ntp) o.push(`ntp server ${n}`); o.push('end');
  const bytes = o.join('\n').length; return ['Building configuration...', '', `Current configuration : ${bytes} bytes`, ...o]; }
function ifConfig(d: Dev, i: Iface): string[] { const o = [`interface ${i.name}`];
  if (i.desc) o.push(` description ${i.desc}`);
  if (d.kind === 'switch' && /Ethernet/.test(i.name)) {
    if (i.mode !== 'trunk' && i.vlan !== 1) o.push(` switchport access vlan ${i.vlan}`); if (i.native !== 1) o.push(` switchport trunk native vlan ${i.native}`);
    if (i.allowed !== 'all') o.push(` switchport trunk allowed vlan ${i.allowed}`); if (i.mode) o.push(` switchport mode ${i.mode}`); if (i.nonego) o.push(' switchport nonegotiate');
    if (i.ps) { if (i.psMax !== 1) o.push(` switchport port-security maximum ${i.psMax}`); if (i.psViol !== 'shutdown') o.push(` switchport port-security violation ${i.psViol}`); if (i.psSticky) o.push(' switchport port-security mac-address sticky'); o.push(' switchport port-security'); }
  } else if (!i.name.startsWith('Dot11Radio')) o.push(i.ip ? ` ip address ${i.ip} ${i.mask}` : ' no ip address');
  if (i.name.startsWith('Dot11Radio')) { o.push(' no ip address'); if (i.cipher) o.push(` encryption mode ciphers ${i.cipher}`); for (const s of i.ssids) o.push(` ssid ${s}`); }
  if (i.aclIn) o.push(` ip access-group ${i.aclIn} in`); if (i.aclOut) o.push(` ip access-group ${i.aclOut} out`); if (i.nat) o.push(` ip nat ${i.nat}`); if (!i.cdp) o.push(' no cdp enable');
  if (!i.poe && d.kind === 'switch' && /^Gig/.test(i.name)) o.push(' power inline never');
  if (i.shut) o.push(' shutdown'); if (i.name.startsWith('Dot11Radio')) o.push(i.name.endsWith('0') ? ' station-role root' : ' station-role root');
  if (i.portfast) o.push(' spanning-tree portfast'); if (i.bpdu) o.push(' spanning-tree bpduguard enable'); if (i.trust) o.push(' ip dhcp snooping trust'); return o; }
function runningIf(d: Dev, n: string): string[] { const i = d.ifs.find(x => x.name === n); if (!i) return ['% Invalid interface']; const c = ifConfig(d, i); return ['Building configuration...', '', `Current configuration : ${c.join('\n').length + 5} bytes`, '!', ...c, 'end']; }
function status(i: Iface): [string, string] { if (i.errdis) return ['down', 'down']; if (i.shut) return ['administratively down', 'down']; if (/^(Vlan|BVI|Loopback)/.test(i.name)) return ['up', 'up'];
  if (i.name.startsWith('Dot11Radio')) return ['up', 'up']; return i.link ? ['up', 'up'] : ['down', 'down']; }
function ipBrief(d: Dev): string[] { return [pad('Interface', 23) + pad('IP-Address', 16) + 'OK? Method Status                Protocol',
  ...d.ifs.map(i => { const [st, pr] = status(i); return pad(i.name, 23) + pad(i.ip || 'unassigned', 16) + 'YES ' + pad(i.ip ? 'manual' : 'unset', 7) + pad(st, 22) + pr; })]; }
function portStatus(i: Iface): string { return i.errdis ? 'err-disabled' : i.shut ? 'disabled' : i.link ? 'connected' : 'notconnect'; }
function ifStatus(d: Dev): string[] { return [pad('Port', 13) + pad('Name', 19) + pad('Status', 13) + pad('Vlan', 11) + 'Duplex  Speed Type',
  ...d.ifs.filter(i => /Ethernet/.test(i.name)).map(i => { const te = i.name.startsWith('Ten'); const st = portStatus(i);
    return pad(short(i.name), 13) + pad(i.desc.slice(0, 18), 19) + pad(st, 13) + pad(i.mode === 'trunk' ? 'trunk' : String(i.vlan), 11) + (st === 'connected' ? (te ? '  full    10G' : 'a-full a-1000') : (te ? '  full    10G' : '  auto   auto')) + ' ' + (te ? 'SFP-10GBase-SR' : '10/100/1000BaseTX'); })]; }
function trunkUp(i: Iface) { return i.mode === 'trunk' && up(i); }
function ifTrunk(d: Dev): string[] { const t = d.ifs.filter(trunkUp); if (!t.length) return [];
  return ['', 'Port        Mode             Encapsulation  Status        Native vlan', ...t.map(i => pad(short(i.name), 12) + pad(i.nonego ? 'on' : 'on', 17) + pad('802.1q', 15) + pad('trunking', 14) + i.native),
    '', 'Port        Vlans allowed on trunk', ...t.map(i => pad(short(i.name), 12) + (i.allowed === 'all' ? '1-4094' : i.allowed)),
    '', 'Port        Vlans allowed and active in management domain', ...t.map(i => pad(short(i.name), 12) + activeOn(d, i))]; }
function activeOn(d: Dev, i: Iface) { const all = [1, ...d.vlans.map(v => v.id)]; const al = i.allowed === 'all' ? all : (vlanList(i.allowed) || []).filter(v => all.includes(v)); return compactVl(al) || 'none'; }
function ifDetail(d: Dev, n: string): string[] { const i = d.ifs.find(x => x.name === n); if (!i) return ['% Invalid interface']; const [st, pr] = status(i);
  return [`${i.name} is ${st}, line protocol is ${pr}${d.kind === 'switch' && /Ethernet/.test(i.name) ? ` (${portStatus(i)})` : ''}`, `  Hardware is ${i.name.startsWith('Ten') ? 'Ten Gigabit Ethernet' : i.name.startsWith('Dot11') ? '802.11 radio' : /Ethernet/.test(i.name) ? 'Gigabit Ethernet' : 'Ethernet SVI'}, address is 00a3.d1${(d.ifs.indexOf(i) + 16).toString(16).padStart(2, '0')}.4b0${d.kind === 'router' ? 1 : d.kind === 'switch' ? 2 : 3}`,
    ...(i.desc ? [`  Description: ${i.desc}`] : []), ...(i.ip ? [`  Internet address is ${i.ip}/${maskBits(i.mask)}`] : []), '  MTU 1500 bytes, BW 1000000 Kbit/sec, DLY 10 usec,', `  ${i.link || !/Ethernet/.test(i.name) ? 'Full-duplex, 1000Mb/s' : 'Auto-duplex, Auto-speed'}, media type is ${i.name.startsWith('Ten') ? 'SFP-10GBase-SR' : '10/100/1000BaseTX'}`,
    `  5 minute input rate ${up(i) && i.link ? 1000 + (d.ifs.indexOf(i) * 7919) % 90000 : 0} bits/sec, ${up(i) && i.link ? 3 + d.ifs.indexOf(i) % 40 : 0} packets/sec`]; }
function vlanBrief(d: Dev): string[] { const access = (id: number) => d.ifs.filter(i => /Ethernet/.test(i.name) && i.mode !== 'trunk' && i.vlan === id && !i.name.startsWith('Ten')).map(i => short(i.name));
  const row = (id: number | string, name: string, st: string, ports: string[]) => { const chunks: string[] = []; for (let k = 0; k < ports.length; k += 4) chunks.push(ports.slice(k, k + 4).join(', ')); const first = pad(id, 5) + pad(name, 33) + pad(st, 10);
    return [first + (chunks[0] || ''), ...chunks.slice(1).map(c => ' '.repeat(48) + c)]; };
  return ['', 'VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------',
    ...row(1, 'default', 'active', access(1)), ...d.vlans.flatMap(v => row(v.id, v.name, 'active', access(v.id))),
    ...row(1002, 'fddi-default', 'act/unsup', []), ...row(1003, 'token-ring-default', 'act/unsup', []), ...row(1004, 'fddinet-default', 'act/unsup', []), ...row(1005, 'trnet-default', 'act/unsup', [])]; }
function ipRoute(d: Dev): string[] { const o = ['Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP', '       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area', '       * - candidate default, U - per-user static route', ''];
  const def = d.routes.find(r => r.net === '0.0.0.0'); o.push(def ? `Gateway of last resort is ${def.hop} to network 0.0.0.0` : 'Gateway of last resort is not set', '');
  if (def) o.push(`S*    0.0.0.0/0 [1/0] via ${def.hop}`);
  for (const i of d.ifs) if (i.ip && up(i) && status(i)[1] === 'up') { const b = maskBits(i.mask); o.push(`      ${netOf(i.ip, i.mask)}/${b} is variably subnetted, 2 subnets, 2 masks`, `C        ${netOf(i.ip, i.mask)}/${b} is directly connected, ${i.name}`, `L        ${i.ip}/32 is directly connected, ${i.name}`); }
  for (const r of d.routes) if (r.net !== '0.0.0.0') o.push(`S     ${r.net}/${maskBits(r.mask)} [1/0] via ${r.hop}`); return o; }
function showAcl(d: Dev): string[] { const o: string[] = []; for (const [n, rules] of Object.entries(d.acls)) { o.push(`${+n < 100 ? 'Standard' : 'Extended'} IP access list ${n}`); rules.forEach((r, k) => o.push(`    ${(k + 1) * 10} ${r.replace(/^(permit|deny) (\S+) (\d+\.\d+\.\d+\.\d+)$/, '$1 $2, wildcard bits $3')}`)); } return o; }
function showSsh(d: Dev): string[] { if (!d.rsa) return ['SSH Disabled - version 2.0', '%Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).'];
  return [`SSH Enabled - version ${d.sshVer === 2 ? '2.0' : '1.99'}`, 'Authentication methods:publickey,keyboard-interactive,password', 'Authentication timeout: 120 secs; Authentication retries: 3', `Minimum expected Diffie Hellman key size : 2048 bits`, `IOS Keys in SECSH format(ssh-rsa, base64 encoded): ${d.hostname}.${d.domain}`, `RSA key size: ${d.rsa} bits`]; }
function showPsec(d: Dev): string[] { const p = d.ifs.filter(i => i.ps); return ['Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action', '                (Count)       (Count)          (Count)', '---------------------------------------------------------------------------',
  ...p.map(i => pad('    ' + short(i.name), 13) + pad(String(i.psMax).padStart(9), 15) + pad(String(i.link ? 1 : 0).padStart(8), 13) + pad(String(i.errdis ? 1 : 0).padStart(10), 19) + i.psViol[0].toUpperCase() + i.psViol.slice(1)),
  '---------------------------------------------------------------------------', `Total Addresses in System (excluding one mac per port)     : 0`, `Max Addresses limit in System (excluding one mac per port) : 4096`]; }
function showPsecIf(d: Dev, n: string): string[] { const i = d.ifs.find(x => x.name === n); if (!i) return ['% Invalid interface'];
  return [`Port Security              : ${i.ps ? 'Enabled' : 'Disabled'}`, `Port Status                : ${i.errdis ? 'Secure-shutdown' : i.ps && up(i) ? 'Secure-up' : 'Secure-down'}`, `Violation Mode             : ${i.psViol[0].toUpperCase() + i.psViol.slice(1)}`, 'Aging Time                 : 0 mins', 'Aging Type                 : Absolute',
    `Maximum MAC Addresses      : ${i.psMax}`, `Total MAC Addresses        : ${i.ps && i.link ? 1 : 0}`, `Sticky MAC Addresses       : ${i.psSticky && i.link ? 1 : 0}`, `Security Violation Count   : ${i.errdis ? 1 : 0}`]; }
function showSnoop(d: Dev): string[] { return [`Switch DHCP snooping is ${d.snoop ? 'enabled' : 'disabled'}`, `DHCP snooping is configured on following VLANs:`, d.snoopVlans || 'none', 'DHCP snooping is operational on following VLANs:', d.snoop ? d.snoopVlans || 'none' : 'none', '',
  'Interface                  Trusted    Allow option    Rate limit (pps)', '-----------------------    -------    ------------    ----------------', ...d.ifs.filter(i => i.trust).map(i => pad(i.name, 27) + pad('yes', 11) + pad('yes', 16) + 'unlimited')]; }
function macTable(d: Dev): string[] { const rows = d.ifs.filter(i => i.link && up(i) && !i.name.startsWith('Ten')).slice(0, 12);
  return ['          Mac Address Table', '-------------------------------------------', '', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----',
    ...rows.map((i, k) => pad('  ' + (i.mode === 'trunk' ? 1 : i.vlan), 8) + pad(`00a3.d1${(k + 16).toString(16)}.${(4096 + k * 37).toString(16).slice(-4)}`, 18) + pad(i.psSticky ? 'STATIC' : 'DYNAMIC', 12) + short(i.name)), `Total Mac Addresses for this criterion: ${rows.length}`]; }
function cdpNeighbors(d: Dev): string[] { if (!d.cdp) return ['% CDP is not enabled'];
  const n: [string, string, string, string][] = d.kind === 'router' ? [['FW-A', 'Gig 0/0/1', 'R S I', 'Gig 1/1'], ['ISP-PE7', 'Gig 0/0/0', 'R B', 'Gig 0/3/1']] : d.kind === 'switch' ? [['CORE-SW1', 'Ten 1/1/1', 'R S I', 'Ten 1/0/7'], ['AP-1', 'Gig 1/0/24', 'T I', 'Gig 0']] : [['ACC-SW1', 'Gig 0', 'R S I', 'Gig 1/0/24']];
  const vis = n.filter(([, loc]) => { const name = loc.replace('Gig ', 'GigabitEthernet').replace('Ten ', 'TenGigabitEthernet').replace(' ', ''); const i = d.ifs.find(x => x.name === name); return i && i.cdp && up(i); });
  return ['Capability Codes: R - Router, T - Trans Bridge, B - Source Route Bridge', '                  S - Switch, H - Host, I - IGMP, r - Repeater, P - Phone', '', 'Device ID        Local Intrfce     Holdtme    Capability  Platform  Port ID',
    ...vis.map(([id, loc, cap, port]) => pad(id, 17) + pad(loc, 18) + pad('   151', 11) + pad(cap, 12) + pad(id.startsWith('AP') ? 'AIR-AP' : id.startsWith('ISP') ? 'ASR1001' : 'C9300', 10) + port), '', `Total cdp entries displayed : ${vis.length}`]; }
function dot11Assoc(d: Dev): string[] { const live = d.ifs.filter(i => i.name.startsWith('Dot11Radio') && !i.shut && i.ssids.length);
  return live.flatMap(i => [`802.11 Client Stations on ${i.name}:`, '', `SSID [${i.ssids[0]}] : `, '', 'MAC Address    IP address      Device        Name            Parent         State',
    ...[1, 2, 3].map(k => pad(`7c1c.4e${(k + 32).toString(16)}.19a${k}`, 15) + pad(`10.10.30.${40 + k}`, 16) + pad('ccx-client', 14) + pad('laptop-' + k, 16) + pad('self', 15) + 'EAP-Assoc'), '']); }
function ping(s: IOS, ip: string): string[] { const d = s.dev; const head = ['Type escape sequence to abort.', `Sending 5, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:`];
  const ok = reach(d, ip); const hop = arpKey(d, ip); const first = !d.arp.includes(hop); if (ok) { if (first) d.arp.push(hop); return [...head, first ? '.!!!!' : '!!!!!', `Success rate is ${first ? 80 : 100} percent (${first ? 4 : 5}/5), round-trip min/avg/max = 1/1/2 ms`]; }
  return [...head, '.....', 'Success rate is 0 percent (0/5)']; }
function trace(s: IOS, ip: string): string[] { const ok = reach(s.dev, ip); const r = s.dev.routes.find(x => x.net === '0.0.0.0');
  return ['Type escape sequence to abort.', `Tracing the route to ${ip}`, 'VRF info: (vrf in name/id, vrf out name/id)', ...(ok ? [`  1 ${r ? r.hop : ip} 1 msec 1 msec 1 msec`, ...(r && r.hop !== ip ? [`  2 198.51.100.9 8 msec 7 msec 8 msec`, `  3 ${ip} 12 msec 11 msec 12 msec`] : [])] : ['  1  *  *  *', '  2  *  *  *'])]; }
/** ARP is for the next hop: a remote address reuses the gateway's entry. */
function arpKey(d: Dev, ip: string): string { const direct = d.ifs.some(i => i.ip && sameNet(i.ip, ip, i.mask)); if (direct) return ip;
  return d.routes.find(r => r.net === '0.0.0.0')?.hop || d.gw || ip; }
/** Who can this device reach? Simple model of the lab topology. */
function reach(d: Dev, ip: string): boolean {
  const ifUp = (n: string) => { const i = d.ifs.find(x => x.name === n); return i && up(i) && status(i)[1] === 'up' ? i : null; };
  if (d.kind === 'router') { const peers: [string, string][] = [['GigabitEthernet0/0/0', '203.0.113.1'], ['GigabitEthernet0/0/1', '10.0.0.2']];
    for (const [n, p] of peers) { const i = ifUp(n); if (i && i.ip && sameNet(i.ip, p, i.mask) && ip === p) return true; if (i && i.ip === ip) return true; }
    const def = d.routes.find(r => r.net === '0.0.0.0'); const wan = ifUp('GigabitEthernet0/0/0'); if (def && wan && wan.ip && sameNet(wan.ip, def.hop, wan.mask) && def.hop === '203.0.113.1' && !ip.startsWith('10.') && !ip.startsWith('192.168.')) return true; return false; }
  if (d.kind === 'switch') { const svi = d.ifs.find(i => i.name.startsWith('Vlan') && i.ip && up(i)); const te = d.ifs.find(i => i.name === 'TenGigabitEthernet1/1/1')!;
    if (!svi) return false; const vid = +svi.name.slice(4); const carried = trunkUp(te) && (te.allowed === 'all' || (vlanList(te.allowed) || []).includes(vid)) && d.vlans.some(v => v.id === vid);
    if (ip === svi.ip) return true; if (!carried) return false; const gwIp = `${svi.ip.split('.').slice(0, 3).join('.')}.1`; return ip === gwIp || (!!d.gw && d.gw === gwIp && !sameNet(ip, svi.ip, svi.mask)); }
  const bvi = d.ifs.find(i => i.name === 'BVI1' && i.ip && up(i)); const ge = d.ifs.find(i => i.name === 'GigabitEthernet0')!; if (!bvi || !up(ge)) return false;
  if (ip === bvi.ip) return true; const gwIp = `${bvi.ip.split('.').slice(0, 3).join('.')}.1`; return ip === gwIp || (!!d.gw && d.gw === gwIp);
}

/* ------------------------------------------------------------------ lab tasks */
export type Task = { id: string; title: string; why: string; hint: string[]; done: (d: Dev, s: IOS) => boolean };
const vtyHardened = (d: Dev) => d.rsa >= 2048 && d.sshVer === 2 && d.users.some(u => u.type === 'secret' && u.priv === 15) && d.vty.login === 'local' && d.vty.transport === 'ssh' && !!d.domain;
const secretOnly = (d: Dev) => !!d.secret && !d.enablePass;
const saved = (_d: Dev, s: IOS) => !s.dev.dirty && JSON.stringify({ ...JSON.parse(s.startup), dirty: false, arp: [] }) === JSON.stringify({ ...s.dev, dirty: false, arp: [] });
const ifn = (d: Dev, n: string) => d.ifs.find(i => i.name === n)!;
const staff = (d: Dev) => Array.from({ length: 20 }, (_, k) => ifn(d, `GigabitEthernet1/0/${k + 1}`));
const unused = (d: Dev) => [21, 22, 23, ...Array.from({ length: 24 }, (_, k) => k + 25)].map(k => ifn(d, `GigabitEthernet1/0/${k}`));
export const TASKS: Record<Kind, Task[]> = {
  router: [
    { id: 'name', title: 'Name the router EDGE-R1', why: 'Every log line and prompt carries the hostname, and SSH keys need one.', hint: ['configure terminal', 'hostname EDGE-R1'], done: d => d.hostname === 'EDGE-R1' },
    { id: 'secret', title: 'Replace the enable password with a secret', why: '"enable password" is stored in clear text or reversible type 7. "enable secret" is a one-way hash.', hint: ['enable secret <a long passphrase>', 'no enable password'], done: secretOnly },
    { id: 'enc', title: 'Encrypt the remaining stored passwords', why: 'Type 7 is weak, but it keeps passwords off screens and screenshots.', hint: ['service password-encryption', 'Then look: do show run | include password'], done: d => d.pwEnc },
    { id: 'wan', title: 'Bring up the internet link', why: 'Gi0/0/0 faces the ISP, which gave you 203.0.113.2/30 with the gateway at .1.', hint: ['interface g0/0/0', 'description ISP uplink', 'ip address 203.0.113.2 255.255.255.252', 'no shutdown', 'do ping 203.0.113.1'], done: d => { const i = ifn(d, 'GigabitEthernet0/0/0'); return i.ip === '203.0.113.2' && i.mask === '255.255.255.252' && !i.shut; } },
    { id: 'lan', title: 'Bring up the link to the firewall', why: 'Gi0/0/1 connects to the firewall\'s outside port at 10.0.0.2/30.', hint: ['interface g0/0/1', 'ip address 10.0.0.1 255.255.255.252', 'no shutdown'], done: d => { const i = ifn(d, 'GigabitEthernet0/0/1'); return i.ip === '10.0.0.1' && i.mask === '255.255.255.252' && !i.shut; } },
    { id: 'route', title: 'Add a default route to the ISP', why: 'Anything not on a connected network goes to the ISP.', hint: ['ip route 0.0.0.0 0.0.0.0 203.0.113.1', 'do show ip route', 'do ping 8.8.8.8'], done: d => d.routes.some(r => r.net === '0.0.0.0' && r.mask === '0.0.0.0' && r.hop === '203.0.113.1') },
    { id: 'ssh', title: 'Allow SSH only, with a local admin account', why: 'Telnet sends passwords in clear text. SSH v2 needs a domain name and an RSA key of 2048 bits or more.', hint: ['ip domain name campus.local', 'crypto key generate rsa modulus 2048', 'ip ssh version 2', 'username admin privilege 15 secret <passphrase>', 'line vty 0 15', 'login local', 'transport input ssh'], done: vtyHardened },
    { id: 'acl', title: 'Only the admin network may log in', why: 'Restrict remote management to 10.10.99.0/24 with a standard ACL on the VTY lines.', hint: ['access-list 10 permit 10.10.99.0 0.0.0.255', 'line vty 0 15', 'access-class 10 in'], done: d => !!d.vty.acl && (d.acls[d.vty.acl] || []).some(r => /^permit 10\.10\.99\.0 0\.0\.0\.255$/.test(r)) },
    { id: 'off', title: 'Turn off what faces the internet and is not needed', why: 'The web UI and CDP give attackers a foothold and free information.', hint: ['no ip http server', 'no ip http secure-server', 'interface g0/0/0', 'no cdp enable'], done: d => !d.http && !d.https && !ifn(d, 'GigabitEthernet0/0/0').cdp },
    { id: 'save', title: 'Add a warning banner and save', why: 'Unsaved changes vanish on reload. Try "reload" before you save to see it happen.', hint: ['banner motd # Authorised access only. Activity is logged. #', 'end', 'copy running-config startup-config'], done: (d, s) => !!d.banner && saved(d, s) },
  ],
  switch: [
    { id: 'name', title: 'Name the switch ACC-SW1', why: 'The hostname appears in logs, CDP and SSH keys.', hint: ['configure terminal', 'hostname ACC-SW1'], done: d => d.hostname === 'ACC-SW1' },
    { id: 'secret', title: 'Replace the enable password with a secret', why: 'A secret is hashed; a password is not.', hint: ['enable secret <passphrase>', 'no enable password'], done: secretOnly },
    { id: 'vlans', title: 'Create the VLANs', why: 'Separate staff, Wi-Fi, management and unused ports so one compromised device cannot reach everything.', hint: ['vlan 10', 'name STAFF', 'vlan 30', 'name WIFI', 'vlan 99', 'name MGMT', 'vlan 999', 'name PARKING'], done: d => [[10, 'STAFF'], [30, 'WIFI'], [99, 'MGMT'], [999, 'PARKING']].every(([id, n]) => d.vlans.some(v => v.id === id && v.name === n)) },
    { id: 'staff', title: 'Put desk ports 1 to 20 in VLAN 10 as edge ports', why: 'Access mode stops trunk negotiation (VLAN hopping); PortFast and BPDU Guard stop a rogue switch from joining.', hint: ['interface range g1/0/1 - 20', 'switchport mode access', 'switchport access vlan 10', 'spanning-tree portfast', 'spanning-tree bpduguard enable'], done: d => staff(d).every(i => i.mode === 'access' && i.vlan === 10 && i.portfast && i.bpdu) },
    { id: 'ap', title: 'Put the access point port in the Wi-Fi VLAN', why: 'Port 24 feeds AP-1 with PoE.', hint: ['interface g1/0/24', 'description AP-1', 'switchport mode access', 'switchport access vlan 30'], done: d => { const i = ifn(d, 'GigabitEthernet1/0/24'); return i.mode === 'access' && i.vlan === 30; } },
    { id: 'trunk', title: 'Lock down the uplink trunk', why: 'Carry only the VLANs you need, use an unused native VLAN and stop DTP negotiation.', hint: ['interface te1/1/1', 'switchport mode trunk', 'switchport trunk allowed vlan 10,30,99', 'switchport trunk native vlan 999', 'switchport nonegotiate'], done: d => { const i = ifn(d, 'TenGigabitEthernet1/1/1'); return i.mode === 'trunk' && i.allowed === '10,30,99' && i.native === 999 && i.nonego; } },
    { id: 'park', title: 'Shut and park every unused port', why: 'A live port in VLAN 1 is an open door for anyone with a cable.', hint: ['interface range g1/0/21 - 23 , g1/0/25 - 48', 'switchport mode access', 'switchport access vlan 999', 'shutdown'], done: d => unused(d).every(i => i.shut && i.vlan === 999) },
    { id: 'psec', title: 'Turn on port security on the desk ports', why: 'Limit each desk port to two MAC addresses so an attacker cannot plug in a hub or spoof many devices.', hint: ['interface range g1/0/1 - 20', 'switchport port-security maximum 2', 'switchport port-security violation restrict', 'switchport port-security mac-address sticky', 'switchport port-security'], done: d => staff(d).every(i => i.ps && i.psMax <= 2) },
    { id: 'mgmt', title: 'Give the switch a management address in VLAN 99', why: 'Manage the switch only from the management VLAN, never VLAN 1.', hint: ['interface vlan 99', 'ip address 10.10.99.2 255.255.255.0', 'no shutdown', 'exit', 'ip default-gateway 10.10.99.1', 'do ping 10.10.99.1'], done: d => { const v = d.ifs.find(i => i.name === 'Vlan99'); return !!v && v.ip === '10.10.99.2' && v.mask === '255.255.255.0' && !v.shut && d.gw === '10.10.99.1'; } },
    { id: 'snoop', title: 'Stop rogue DHCP servers', why: 'DHCP snooping drops server replies on untrusted ports, so a laptop cannot hand out a fake gateway.', hint: ['ip dhcp snooping', 'ip dhcp snooping vlan 10,30', 'interface te1/1/1', 'ip dhcp snooping trust'], done: d => d.snoop && (vlanList(d.snoopVlans) || []).includes(10) && (vlanList(d.snoopVlans) || []).includes(30) && ifn(d, 'TenGigabitEthernet1/1/1').trust },
    { id: 'ssh', title: 'SSH only, with a local admin account', why: 'Same rule as the router: no Telnet.', hint: ['ip domain name campus.local', 'crypto key generate rsa modulus 2048', 'ip ssh version 2', 'username admin privilege 15 secret <passphrase>', 'line vty 0 15', 'login local', 'transport input ssh'], done: vtyHardened },
    { id: 'save', title: 'Save the configuration', why: 'Then check it: show vlan brief, show interfaces status, show port-security.', hint: ['end', 'copy running-config startup-config'], done: saved },
  ],
  ap: [
    { id: 'name', title: 'Name the access point AP-1', why: 'Needed for SSH keys and to tell APs apart in logs.', hint: ['configure terminal', 'hostname AP-1'], done: d => d.hostname === 'AP-1' },
    { id: 'secret', title: 'Replace the default enable password', why: 'Autonomous APs ship with well-known defaults.', hint: ['enable secret <passphrase>', 'no enable password'], done: secretOnly },
    { id: 'guest', title: 'Remove the open GUEST network', why: 'An open SSID with no encryption lets anyone nearby join and read traffic.', hint: ['no dot11 ssid GUEST'], done: d => !d.ssids.GUEST },
    { id: 'ssid', title: 'Create a WPA2 staff network', why: 'WPA2 with AES and a long passphrase. Large sites use WPA2/WPA3-Enterprise with 802.1X instead of a shared key.', hint: ['dot11 ssid CAMPUS-STAFF', 'vlan 30', 'authentication open', 'authentication key-management wpa version 2', 'wpa-psk ascii 0 <12+ character passphrase>', 'guest-mode'], done: d => { const s = d.ssids['CAMPUS-STAFF']; return !!s && s.km === 'wpa version 2' && s.psk.length >= 12 && s.auth === 'open'; } },
    { id: 'radios', title: 'Turn on both radios with AES only', why: 'TKIP is broken; AES-CCMP only. Radio 0 is 2.4 GHz, radio 1 is 5 GHz.', hint: ['interface dot11Radio0', 'encryption mode ciphers aes-ccm', 'ssid CAMPUS-STAFF', 'no shutdown', 'interface dot11Radio1', 'encryption mode ciphers aes-ccm', 'ssid CAMPUS-STAFF', 'no shutdown'], done: d => ['Dot11Radio0', 'Dot11Radio1'].every(n => { const i = ifn(d, n); return !i.shut && i.cipher === 'aes-ccm' && i.ssids.includes('CAMPUS-STAFF'); }) },
    { id: 'mgmt', title: 'Give the AP a management address', why: 'BVI1 is the AP\'s own address; manage it from inside only.', hint: ['interface bvi1', 'ip address 10.10.30.5 255.255.255.0', 'no shutdown', 'exit', 'ip default-gateway 10.10.30.1', 'no ip http server'], done: d => { const b = ifn(d, 'BVI1'); return b.ip === '10.10.30.5' && !b.shut && d.gw === '10.10.30.1' && !d.http; } },
    { id: 'ssh', title: 'SSH only, then save', why: 'No Telnet on anything you manage.', hint: ['ip domain name campus.local', 'crypto key generate rsa modulus 2048', 'username admin privilege 15 secret <passphrase>', 'line vty 0 15', 'login local', 'transport input ssh', 'end', 'write memory'], done: (d, s) => vtyHardened(d) && saved(d, s) },
  ],
};

/* ------------------------------------------------------------------ attacks you can try against your config */
export type Attack = { id: string; name: string; run: (s: IOS) => { lines: string[]; verdict: 'blocked' | 'worked' } };
export const ATTACKS: Record<Kind, Attack[]> = {
  router: [
    { id: 'telnet', name: 'Telnet login attempt from the internet', run: s => { const d = s.dev; const tel = /telnet|all/.test(d.vty.transport); const acl = !!d.vty.acl;
      if (!tel) return { verdict: 'blocked', lines: ['attacker$ telnet 203.0.113.2', 'Trying 203.0.113.2...', 'telnet: Unable to connect to remote host: Connection refused'] };
      if (acl) return { verdict: 'blocked', lines: ['attacker$ telnet 203.0.113.2', 'Trying 203.0.113.2...', 'Connection closed by foreign host.', '(The VTY access-class dropped a source outside 10.10.99.0/24.)'] };
      const weak = d.vty.login === 'login' && /^(cisco|Cisco|password)$/.test(d.vty.pass);
      return { verdict: weak ? 'worked' : 'blocked', lines: ['attacker$ telnet 203.0.113.2', 'Trying 203.0.113.2...', 'Connected to 203.0.113.2.', '', 'User Access Verification', '', ...(weak ? ['Password: cisco', `${d.hostname}>`, '(Default password accepted, and the session crossed the internet in clear text.)'] : ['Password:', '% Bad passwords', '(Telnet is still open, and anything typed crosses the internet in clear text.)'])] }; } },
    { id: 'brute', name: 'Password-guessing from the internet', run: s => { const d = s.dev; const ssh = /ssh|all/.test(d.vty.transport) && d.rsa >= 768, tel = /telnet|all/.test(d.vty.transport);
      const proto = ssh ? 'ssh' : tel ? 'telnet' : ''; const cmd = `attacker$ hydra -l admin -P rockyou.txt ${proto || 'ssh'}://203.0.113.2`;
      if (!proto) return { verdict: 'blocked', lines: [cmd, `[ERROR] could not connect to ${'ssh'}://203.0.113.2:22 - Connection refused`] };
      if (d.vty.acl) return { verdict: 'blocked', lines: [cmd, '[ERROR] all children were disabled due too many connection errors', '(The access-class only lets 10.10.99.0/24 reach the VTY lines.)'] };
      if (d.blockFor) return { verdict: 'blocked', lines: [cmd, '[ATTEMPT] 3 of 14344399', `${stamp()}: %SEC_LOGIN-1-QUIET_MODE_ON: Still timeleft for watching failures is 52 secs, [user: admin] [Source: 198.51.100.66] [localport: ${proto === 'ssh' ? 22 : 23}] [Reason: Login Authentication Failed] [ACL: sl_def_acl] at ${new Date().toTimeString().slice(0, 8)}`, '(login block-for paused logins. An access-class on the VTY lines would stop it completely.)'] };
      return { verdict: 'worked', lines: [cmd, `[DATA] attacking ${proto}://203.0.113.2:${proto === 'ssh' ? 22 : 23}/`, '[STATUS] 412.00 tries/min, 412 tries in 00:01h', `(Unlimited guesses from anywhere on the internet${proto === 'telnet' ? ', in clear text' : ''}. Add an access-class, or at least "login block-for 120 attempts 3 within 60".)`] }; } },
  ],
  switch: [
    { id: 'hub', name: 'Someone plugs a hub with three laptops into desk port 5', run: s => { const i = ifn(s.dev, 'GigabitEthernet1/0/5');
      if (i.shut) return { verdict: 'blocked', lines: ['(Port 5 is shut down: no link.)'] };
      if (!i.ps || i.psMax >= 3) return { verdict: 'worked', lines: [`${stamp()}: %LINK-3-UPDOWN: Interface GigabitEthernet1/0/5, changed state to up`, '(Three unknown devices are now on the staff VLAN. Port security would have stopped this.)'] };
      if (i.psViol === 'shutdown') { i.errdis = true; s.onChange(); return { verdict: 'blocked', lines: [`${stamp()}: %PM-4-ERR_DISABLE: psecure-violation error detected on Gi1/0/5, putting Gi1/0/5 in err-disable state`, `${stamp()}: %PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address 7c1c.4e21.9a03 on port GigabitEthernet1/0/5.`, `${stamp()}: %LINEPROTO-5-UPDOWN: Line protocol on Interface GigabitEthernet1/0/5, changed state to down`, '(The port is err-disabled. To recover: interface g1/0/5, shutdown, no shutdown.)'] }; }
      return { verdict: 'blocked', lines: [`${stamp()}: %PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address 7c1c.4e21.9a03 on port GigabitEthernet1/0/5.`, `(Violation mode ${i.psViol}: traffic from the extra devices is dropped${i.psViol === 'restrict' ? ' and counted' : ''}; the port stays up for the real user.)`] }; } },
    { id: 'dhcp', name: 'A laptop on desk port 9 runs a rogue DHCP server', run: s => { const d = s.dev, i = ifn(d, 'GigabitEthernet1/0/9'); const vl = vlanList(d.snoopVlans) || [];
      if (d.snoop && vl.includes(i.vlan) && !i.trust) return { verdict: 'blocked', lines: [`${stamp()}: %DHCP_SNOOPING-5-DHCP_SNOOPING_UNTRUSTED_PORT: DHCP_SNOOPING drop message on untrusted port, message type: DHCPOFFER, MAC sa: 7c1c.4e21.9a09`, '(Clients only accept offers that arrive through the trusted uplink.)'] };
      return { verdict: 'worked', lines: ['(The rogue server answers first and hands out itself as the default gateway. Every client on the VLAN now sends its traffic through the attacker\'s laptop.)'] }; } },
    { id: 'unused', name: 'A visitor plugs into the unused wall jack on port 30', run: s => { const i = ifn(s.dev, 'GigabitEthernet1/0/30');
      if (i.shut) return { verdict: 'blocked', lines: ['(Port 30 is administratively down: the visitor gets no link light.)'] };
      return { verdict: 'worked', lines: [`${stamp()}: %LINK-3-UPDOWN: Interface GigabitEthernet1/0/30, changed state to up`, `(The visitor is on VLAN ${i.vlan}${i.vlan === 1 ? ', the default VLAN, where the switch\'s own VLAN 1 lives' : ''}. Unused ports should be shut and parked in an unused VLAN.)`] }; } },
  ],
  ap: [
    { id: 'open', name: 'A neighbour scans for Wi-Fi from the car park', run: s => { const d = s.dev; const live = d.ifs.filter(i => i.name.startsWith('Dot11Radio') && !i.shut).flatMap(i => i.ssids.map(n => [n, d.ssids[n], i.cipher] as const));
      if (!live.length) return { verdict: 'blocked', lines: ['neighbour$ nmcli dev wifi list', '(No networks broadcast from this AP: the radios are off.)'] };
      const open = live.filter(([, x]) => x && !x.km); const tk = live.filter(([, , c]) => /tkip/.test(c));
      const rows = d.ifs.filter(i => i.name.startsWith('Dot11Radio') && !i.shut).flatMap(i => i.ssids.map(n => pad(n, 18) + pad(d.ssids[n] && d.ssids[n].km ? `WPA2${/tkip/.test(i.cipher) ? ' (TKIP)' : ''}` : '--', 13) + (i.name.endsWith('1') ? '5 GHz' : '2.4 GHz')));
      return { verdict: open.length || tk.length ? 'worked' : 'blocked', lines: ['neighbour$ nmcli dev wifi list', 'SSID              SECURITY     BAND', ...rows,
        open.length ? `(${open[0][0]} is open: the neighbour joins and can read unencrypted traffic.)` : tk.length ? '(TKIP is allowed: an old, broken cipher. Use AES-CCMP only.)' : '(WPA2 with AES only: without the passphrase there is nothing to join.)'] }; } },
  ],
};

/** LED state of each front-panel port for the 3D model. */
export function leds(d: Dev): { name: string; s: 'up' | 'off' | 'err' | 'down' }[] { return d.ifs.filter(i => /Ethernet|Dot11/.test(i.name)).map(i => ({ name: i.name, s: i.errdis ? 'err' : i.shut ? 'off' : (i.link || i.name.startsWith('Dot11')) ? 'up' : 'down' })); }
