// Hardware Atlas page controller: wires the 3D engine to the inventory, toolbar and, on the rack
// page, the attack scenarios. Part text lives in the page (hub/atlas.py) so it reads without
// JavaScript; this file adds the model, selection, camera presets and traffic.
import { Engine, along, type V3, type Packet } from './hw3d.js';
import { MATS, SERVER_VIEWS, RACK_VIEWS, serverParts, rackParts, portOf, AP_POS } from './atlasmodels.js';


function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

function start(root: HTMLElement) {
  const model = root.dataset.model === 'rack' ? 'rack' : 'server';
  const canvas = root.querySelector<HTMLCanvasElement>('#at-canvas')!, status = root.querySelector<HTMLElement>('#at-status')!;
  const views = model === 'rack' ? RACK_VIEWS : SERVER_VIEWS;
  let eng: Engine;
  try { eng = new Engine(canvas, { mats: MATS, view: views.studio, grid: model === 'rack' ? 420 : 160, floorY: 0, minDist: model === 'rack' ? 60 : 25, maxDist: model === 'rack' ? 700 : 300 }); }
  catch { status.textContent = 'This browser cannot draw the 3D model (WebGL 2 is off or unsupported). Every part is still described in the list.'; status.classList.add('failed'); root.classList.add('no-3d'); return; }
  eng.setParts(model === 'rack' ? rackParts() : serverParts());
  status.hidden = true; root.classList.add('ready');

  // ---------------------------------------------------------------- inventory and selection
  const items = [...root.querySelectorAll<HTMLDetailsElement>('details[data-part]')];
  const keys = items.map(d => d.dataset.part!);
  const allBtn = root.querySelector<HTMLButtonElement>('#at-all');
  const callout = root.querySelector<HTMLElement>('#at-callout')!, calloutName = callout.querySelector('b')!, calloutTag = callout.querySelector('span')!;
  const isolate = model === 'server';
  let syncing = false;
  const select = (id: string, fly = true) => {
    eng.selected = id; eng.ghost.clear();
    if (id && isolate) for (const k of keys) if (k !== id) eng.ghost.add(k);
    syncing = true; for (const d of items) d.open = d.dataset.part === id; syncing = false;
    const it = items.find(d => d.dataset.part === id);
    if (it) { it.scrollIntoView({ block: 'nearest', behavior: eng.reduce ? 'auto' : 'smooth' }); calloutName.textContent = it.querySelector('summary b')?.textContent || ''; calloutTag.textContent = it.dataset.tag || ''; }
    callout.hidden = !id; if (allBtn) allBtn.hidden = !id;
    if (fly) { if (id) { const c = eng.where(id); eng.fly({ target: c, dist: Math.max(model === 'rack' ? 110 : 34, Math.min(model === 'rack' ? 260 : 110, eng.size(id) * (model === 'rack' ? 1.9 : 2.3))) }); }
      else eng.fly({ target: views.studio.target, dist: views.studio.dist }); }
    eng.kick(); };
  for (const d of items) d.addEventListener('toggle', () => { if (syncing) return; if (d.open) select(d.dataset.part!); else if (eng.selected === d.dataset.part) select(''); });
  eng.onPick = id => select(id === eng.selected ? '' : id);
  eng.onHover = id => { canvas.classList.toggle('over', !!id); eng.kick(); };
  allBtn?.addEventListener('click', () => select(''));
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-hide]')) b.addEventListener('click', () => {
    const id = b.dataset.hide!, on = !eng.hidden.has(id); if (on) eng.hidden.add(id); else eng.hidden.delete(id);
    b.setAttribute('aria-pressed', String(on)); b.closest('.at-row')?.classList.toggle('off', on); eng.kick(); });

  // ---------------------------------------------------------------- toolbar
  const angle = root.querySelector<HTMLSelectElement>('#at-angle');
  angle?.addEventListener('change', () => { const v = views[angle.value]; if (v) { select('', false); eng.fly(v); } });
  canvas.addEventListener('hw-interact', () => { if (angle && angle.value !== 'free') angle.value = 'free'; rot?.setAttribute('aria-pressed', 'false'); });
  const rot = root.querySelector<HTMLButtonElement>('#at-rotate');
  rot?.addEventListener('click', () => { eng.autoRotate = !eng.autoRotate; rot.setAttribute('aria-pressed', String(eng.autoRotate)); eng.kick(); });
  root.querySelector('#at-plus')?.addEventListener('click', () => eng.zoom(.85));
  root.querySelector('#at-minus')?.addEventListener('click', () => eng.zoom(1.18));
  root.querySelector('#at-reset')?.addEventListener('click', () => { select('', false); eng.hidden.clear(); setMode('assembled');
    for (const b of root.querySelectorAll('[data-hide]')) { b.setAttribute('aria-pressed', 'false'); b.closest('.at-row')?.classList.remove('off'); }
    if (angle) angle.value = 'studio'; eng.fly(views.studio); });
  const slider = root.querySelector<HTMLInputElement>('#at-explode'), pct = root.querySelector<HTMLOutputElement>('#at-pct');
  const modes = [...root.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  const setMode = (m: string) => { for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    for (const k of ['cover', 'bezel']) if (m === 'inside') eng.hidden.add(k); else if (!root.querySelector(`[data-hide="${k}"][aria-pressed="true"]`)) eng.hidden.delete(k);
    const t = m === 'exploded' ? 1 : 0; eng.setExplode(t); if (slider) { slider.value = String(t * 100); if (pct) pct.value = `${t * 100}%`; }
    if (m === 'inside') { eng.fly(views.board); if (angle) angle.value = 'board'; } else if (m === 'exploded' && !eng.selected) eng.fly({ yaw: views.studio.yaw + .25, pitch: .5, dist: views.studio.dist * 1.6, target: [0, 10, -6] }); eng.kick(); };
  for (const b of modes) b.addEventListener('click', () => setMode(b.dataset.mode!));
  slider?.addEventListener('input', () => { const t = +slider.value / 100; eng.setExplode(t, true); if (pct) pct.value = `${slider.value}%`;
    for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.mode === (t === 1 ? 'exploded' : t === 0 ? 'assembled' : ''))); });

  // keep the callout on the selected part
  const onFrame: ((dt: number) => void)[] = [];
  eng.onFrame = dt => { for (const f of onFrame) f(dt);
    if (eng.selected) { const [x, y, ok] = eng.project(eng.anchor(eng.selected)); callout.style.setProperty('--x', `${Math.round(x)}px`); callout.style.setProperty('--y', `${Math.round(y)}px`); callout.classList.toggle('behind', !ok); } };

  if (model === 'rack') rackSim(root, eng, onFrame, select);
}

/* ==================================================================== rack traffic scenarios */
type Kind = 'ok' | 'bad' | 'log';
type Flow = { path: string[]; kind: Kind; every: number; stop?: string };
type Outcome = { verdict: 'Normal' | 'Contained' | 'Degraded' | 'Breached'; text: string; red: string[]; amber?: string[] };
type Scenario = { id: string; name: string; story: string; lab: [string, string]; flows: (c: Set<string>) => Flow[]; outcome: (c: Set<string>) => Outcome };
const IN = ['patch', 'router', 'firewall', 'core'];
export const SCENARIOS: Scenario[] = [
  { id: 'normal', name: 'A normal day', lab: ['Packet Lab', '/labs/packets/'],
    story: 'Requests come in from the internet, pass the router and firewall, and the load balancer hands each one to a web server. The web tier calls the app, the app calls the database, every system sends its logs to the SIEM, and storage copies itself to the backup appliance overnight. Staff laptops on Wi-Fi reach the internet through the access point, the PoE switch, the core and the firewall.',
    flows: () => [{ path: [...IN, 'lb', 'web'], kind: 'ok', every: .7 }, { path: ['ap', 'access', 'core', 'firewall', 'router', 'patch'], kind: 'ok', every: 1.4 }, { path: ['web', 'core', 'app'], kind: 'ok', every: 1.1 }, { path: ['app', 'core', 'db'], kind: 'ok', every: 1.3 },
      { path: ['web', 'core', 'siem'], kind: 'log', every: 1.6 }, { path: ['db', 'core', 'siem'], kind: 'log', every: 1.9 }, { path: ['storage', 'core', 'backup'], kind: 'ok', every: 2.4 }],
    outcome: () => ({ verdict: 'Normal', text: 'This is the baseline a SOC learns: which systems talk to which, how much and when. Anything that breaks the pattern is worth a look.', red: [] }) },
  { id: 'ddos', name: 'DDoS flood', lab: ['SOC Simulator', '/labs/soc/'],
    story: 'A botnet sends far more traffic than the internet link and firewall can handle, so real customers can no longer get through. Nothing is stolen: the goal is to knock the service offline.',
    flows: c => [{ path: [...IN, 'lb', 'web'], kind: 'bad', every: .09, stop: c.has('ddos') ? 'router' : 'firewall' }, { path: [...IN, 'lb', 'web'], kind: 'ok', every: .8, stop: c.has('ddos') ? undefined : 'firewall' }],
    outcome: c => c.has('ddos') ? { verdict: 'Contained', text: 'Upstream scrubbing and rate limits drop the flood at the edge, before it fills the link. Customer requests still reach the web servers.', red: [], amber: ['router'] }
      : { verdict: 'Degraded', text: 'The flood fills the link and exhausts the firewall\'s connection table. Legitimate requests are dropped with the junk: the site is down until upstream DDoS protection or the ISP steps in.', red: [], amber: ['firewall', 'router', 'lb'] } },
  { id: 'lateral', name: 'Lateral movement', lab: ['Active Directory Lab', '/labs/active-directory/'],
    story: 'An attacker exploits a bug in the web application and gets a shell on the web server. From there they try to reach the database and the app server directly, looking for credentials and data.',
    flows: c => [{ path: ['web', 'core', 'db'], kind: 'bad', every: .45, stop: c.has('seg') ? 'core' : undefined }, { path: ['web', 'core', 'app'], kind: 'bad', every: .6, stop: c.has('seg') ? 'core' : undefined },
      ...(c.has('seg') ? [{ path: ['core', 'siem'], kind: 'log' as Kind, every: .9 }] : [])],
    outcome: c => c.has('seg') ? { verdict: 'Contained', text: 'Segmentation means the web tier may only talk to the app tier on one port, and never to the database. The blocked attempts land in the SIEM as alerts, and responders isolate the web server.', red: ['web'] }
      : { verdict: 'Breached', text: 'With a flat network every server can reach every other one. The attacker reaches the database and app server, and nothing in the network path raised an alarm.', red: ['web', 'db', 'app'] } },
  { id: 'ransom', name: 'Ransomware', lab: ['Log Hunt', '/labs/logs/'],
    story: 'Using a stolen admin password, ransomware on the app server encrypts the shared storage, then goes after the backups, because deleting backups is what makes victims pay.',
    flows: c => [{ path: ['app', 'core', 'storage'], kind: 'bad', every: .35 }, { path: ['app', 'core', 'backup'], kind: 'bad', every: .5, stop: c.has('immut') ? 'backup' : undefined },
      { path: ['storage', 'core', 'siem'], kind: 'log', every: 1.2 }],
    outcome: c => c.has('immut') ? { verdict: 'Contained', text: 'Storage is encrypted, but the backup copies are immutable (locked for a set time, even against admins) and a copy sits offline. The team restores from backup instead of paying.', red: ['app', 'storage'] }
      : { verdict: 'Breached', text: 'The backups were reachable with the same admin password, so they are encrypted too. Recovery now depends on paying the attacker or rebuilding from scratch.', red: ['app', 'storage', 'backup'] } },
  { id: 'exfil', name: 'Data theft', lab: ['Packet Lab', '/labs/packets/'],
    story: 'An attacker already inside quietly copies the customer database out to a server they control, in small chunks over HTTPS so it blends in.',
    flows: c => [{ path: ['db', 'core', 'firewall', 'router', 'patch'], kind: 'bad', every: .4, stop: c.has('egress') ? 'firewall' : undefined },
      ...(c.has('egress') ? [{ path: ['firewall', 'core', 'siem'], kind: 'log' as Kind, every: .8 }] : [])],
    outcome: c => c.has('egress') ? { verdict: 'Contained', text: 'Egress filtering only lets the database talk to the app tier, never to the internet. The firewall blocks the upload and alerts, and the SIEM ties the alert to the database host.', red: ['db'] }
      : { verdict: 'Breached', text: 'Outbound traffic was allowed by default, so the data left over HTTPS. Many breaches are only discovered weeks later, from someone else\'s report.', red: ['db', 'patch'] } },
  { id: 'mgmt', name: 'Management takeover', lab: ['Lockdown Lab', '/labs/physical/'],
    story: 'The servers\' remote-management controllers (BMCs) and the console server were reachable from the main network with a default password. Control of those is control of every machine, even when they are powered off.',
    flows: c => [{ path: [...IN, 'oob'], kind: 'bad', every: .5, stop: c.has('oob') ? 'firewall' : undefined }, ...(c.has('oob') ? [] : [{ path: ['oob', 'core', 'db'], kind: 'bad' as Kind, every: .7 }, { path: ['oob', 'core', 'web'], kind: 'bad' as Kind, every: .8 }])],
    outcome: c => c.has('oob') ? { verdict: 'Contained', text: 'Management ports live on a separate out-of-band network with its own access and MFA. From the data network there is simply no route to them.', red: [] }
      : { verdict: 'Breached', text: 'From the console server the attacker can reboot servers into their own media, reflash firmware and wipe disks. BMCs should never share a network with users or the internet.', red: ['oob', 'db', 'web'] } },
];
export const CONTROLS = ['ddos', 'seg', 'egress', 'immut', 'oob'];

function rackSim(root: HTMLElement, eng: Engine, onFrame: ((dt: number) => void)[], select: (id: string, fly?: boolean) => void) {
  // cable runs: device port → right-hand cable manager → next device port
  const CM = -27.5, CZ = -41.5, CEIL = AP_POS[1] + 8; // vertical cable manager, ceiling cable tray
  const route = (a: string, b: string): V3[] => { const p = portOf(a), q = portOf(b);
    if (a === 'ap') return [p, [p[0], CEIL, p[2]], [CM, CEIL, CZ], [CM, q[1], CZ], q]; if (b === 'ap') return [p, [CM, p[1], CZ], [CM, CEIL, CZ], [q[0], CEIL, q[2]], q];
    return [p, [CM, p[1], CZ], [CM, q[1], CZ], q]; };
  const segs: [V3, V3, number][] = []; const seen = new Set<string>();
  for (const s of SCENARIOS) for (const f of s.flows(new Set())) for (let i = 1; i < f.path.length; i++) { const k = [f.path[i - 1], f.path[i]].sort().join('-'); if (seen.has(k)) continue; seen.add(k);
    const r = route(f.path[i - 1], f.path[i]); for (let j = 1; j < r.length; j++) segs.push([r[j - 1], r[j], .45]); }
  eng.setLines(segs);
  const pathPts = (ids: string[]) => { const pts: V3[] = []; for (let i = 1; i < ids.length; i++) { const r = route(ids[i - 1], ids[i]); pts.push(...(i === 1 ? r : r.slice(1))); } return pts; };
  const COL: Record<Kind, V3> = { ok: [.3, .62, .98], bad: [.95, .28, .3], log: [.75, .9, 1] };
  type Live = { pts: V3[]; t: number; len: number; kind: Kind; end: number; pop: number };
  let live: Live[] = []; let clock: number[] = []; let flows: Flow[] = [];
  const ctl = new Set<string>(); let sc = SCENARIOS[0];
  const story = root.querySelector<HTMLElement>('#at-story')!, verdict = root.querySelector<HTMLElement>('#at-verdict')!, result = root.querySelector<HTMLElement>('#at-result')!, lab = root.querySelector<HTMLAnchorElement>('#at-lab');
  const plen = (pts: V3[]) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return l; };
  const apply = () => { flows = sc.flows(ctl); clock = flows.map((_, i) => -i * .23); live = [];
    const o = sc.outcome(ctl); story.textContent = sc.story; verdict.textContent = o.verdict; verdict.dataset.v = o.verdict.toLowerCase(); result.textContent = o.text;
    if (lab) { lab.textContent = `Practise it: ${sc.lab[0]}`; lab.href = (document.querySelector<HTMLAnchorElement>('a.brand')?.getAttribute('href') || '/').replace(/\/$/, '') + sc.lab[1]; }
    eng.alert.clear(); for (const id of o.red) eng.alert.set(id, 1); for (const id of o.amber || []) eng.alert.set(id, .45);
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-scenario]')) b.setAttribute('aria-pressed', String(b.dataset.scenario === sc.id));
    if (eng.reduce) still(); eng.animate = !eng.reduce; eng.kick(); };
  // reduced motion: show one frozen snapshot of each flow instead of moving packets
  const still = () => { eng.packets = flows.flatMap(f => { const ids = f.stop ? f.path.slice(0, f.path.indexOf(f.stop) + 1) : f.path; const pts = pathPts(ids);
    return [.25, .55, .85].map(t => ({ p: along(pts, t), s: f.kind === 'log' ? 1.1 : 1.6, c: COL[f.kind] })); }); };
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-scenario]')) b.addEventListener('click', () => { sc = SCENARIOS.find(s => s.id === b.dataset.scenario) || sc; select('', false); apply(); });
  for (const i of root.querySelectorAll<HTMLInputElement>('[data-control]')) i.addEventListener('change', () => { if (i.checked) ctl.add(i.dataset.control!); else ctl.delete(i.dataset.control!); apply(); });
  onFrame.push(dt => { if (eng.reduce) return;
    flows.forEach((f, i) => { clock[i] += dt; if (clock[i] >= f.every) { clock[i] -= f.every;
      const ids = f.stop ? f.path.slice(0, f.path.indexOf(f.stop) + 1) : f.path; const pts = pathPts(ids); const len = plen(pts);
      if (live.length < 160) live.push({ pts, t: 0, len, kind: f.kind, end: f.stop ? 1 : 0, pop: 0 }); } });
    const speed = 120; // cm per second
    for (const k of live) { if (k.t < 1) k.t = Math.min(1, k.t + dt * speed / k.len); else k.pop += dt; }
    live = live.filter(k => k.pop < (k.end ? .35 : .05));
    const out: Packet[] = live.map(k => ({ p: along(k.pts, k.t), s: (k.kind === 'log' ? 1.1 : 1.7) * (k.pop && k.end ? 1 + k.pop * 5 : 1), c: k.end && k.pop ? [1, .45, .2] as V3 : COL[k.kind] }));
    eng.packets = out; });
  apply();
}

const atlasRoot = document.querySelector<HTMLElement>('.atlas[data-model]');
if (atlasRoot) start(atlasRoot);
