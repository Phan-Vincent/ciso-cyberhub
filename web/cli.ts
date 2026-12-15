// Network CLI Lab (/atlas/cli/): a Cisco IOS-style console for an edge router, a 48-port PoE access
// switch and a ceiling access point, beside a live 3D close-up whose port lights follow the
// configuration. Hardening tasks tick themselves off; "test your config" attacks show what an
// attacker would get. State is kept per device in this browser.
import { IOS, TASKS, ATTACKS, leds, type Kind } from './ios.js';
import { Engine, type V3, type View } from './hw3d.js';
import { MATS, deviceParts, ledPos, AP_POS } from './atlasmodels.js';

const KEY = 'cyberhub:cli';
const NAMES: Record<Kind, [string, string]> = { router: ['EDGE-R1', 'Edge router'], switch: ['ACC-SW1', 'Access switch'], ap: ['AP-1', 'Access point'] };
const VIEWS: Record<Kind, View> = {
  router: { yaw: Math.PI + .22, pitch: .12, dist: 27, target: [1, -.3, -37] },
  switch: { yaw: Math.PI + .2, pitch: .1, dist: 27, target: [1, -.3, -37] },
  ap: { yaw: Math.PI + .5, pitch: -.85, dist: 36, target: [0, -1, 0] },
};
const load = (): Record<string, ReturnType<IOS['state']>> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const store = (v: unknown) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage off */ } };
const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

const root = document.querySelector<HTMLElement>('#cli');
if (root) start(root);

function start(root: HTMLElement) {
  const out = root.querySelector<HTMLElement>('#cli-out')!, form = root.querySelector<HTMLFormElement>('#cli-form')!, input = root.querySelector<HTMLInputElement>('#cli-in')!, ps1 = root.querySelector<HTMLElement>('#cli-ps1')!;
  const title = root.querySelector<HTMLElement>('#cli-title')!, tasksEl = root.querySelector<HTMLOListElement>('#cli-tasks')!, score = root.querySelector<HTMLElement>('#cli-score')!, taskTitle = root.querySelector<HTMLElement>('#cli-task-title')!;
  const attacksEl = root.querySelector<HTMLElement>('#cli-attacks')!, bar = root.querySelector<HTMLElement>('#cli-bar i');
  const saved = load(); const sessions = new Map<Kind, IOS>(); const logs = new Map<Kind, HTMLElement[]>();
  let kind: Kind = (new URLSearchParams(location.search).get('device') as Kind) || 'router'; if (!NAMES[kind]) kind = 'router';
  const ses = (k: Kind) => { let s = sessions.get(k); if (!s) { s = new IOS(k, saved[k]); s.onChange = () => { saved[k] = s!.state(); store(saved); refresh(); }; sessions.set(k, s); } return s; };

  // ------------------------------------------------------------- terminal
  const print = (lines: string[], cls = '') => { for (const l of lines) { const d = el('div', cls); d.textContent = l || ' '; out.append(d); (logs.get(kind) || logs.set(kind, []).get(kind)!).push(d); }
    while (out.childElementCount > 600) out.firstElementChild!.remove(); out.scrollTop = out.scrollHeight; };
  const setPrompt = () => { const s = ses(kind); ps1.textContent = s.prompt(); input.type = s.secretInput ? 'password' : 'text'; };
  let hist = -1;
  form.addEventListener('submit', e => { e.preventDefault(); const s = ses(kind), v = input.value; const masked = s.secretInput;
    print([s.prompt() + (masked ? '' : v)], 'cmd'); input.value = ''; hist = -1; const r = s.input(v); print(r, r.some(l => l.startsWith('%')) ? 'err-ish' : ''); setPrompt(); refresh(); });
  input.addEventListener('keydown', e => { const s = ses(kind);
    if (e.key === '?' && !s.pending) { e.preventDefault(); print([s.prompt() + input.value + '?'], 'cmd'); print(s.help(input.value), 'sys'); return; }
    if (e.key === 'Tab') { e.preventDefault(); input.value = s.complete(input.value); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const h = s.history; if (!h.length) return; e.preventDefault();
      hist = e.key === 'ArrowUp' ? (hist < 0 ? h.length - 1 : Math.max(0, hist - 1)) : (hist < 0 ? -1 : hist + 1); if (hist >= h.length) hist = -1; input.value = hist < 0 ? '' : h[hist]; return; }
    if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (!['user', 'exec'].includes(s.mode)) { print([s.prompt() + '^Z'], 'cmd'); print(s.input('end')); setPrompt(); refresh(); } } });
  out.addEventListener('click', () => { if (!getSelection()?.toString()) input.focus(); });

  // ------------------------------------------------------------- tasks and attacks
  const refresh = () => { const s = ses(kind), d = s.dev, ts = TASKS[kind]; let n = 0;
    for (const li of tasksEl.querySelectorAll<HTMLLIElement>('li[data-task]')) { const t = ts.find(x => x.id === li.dataset.task)!; const ok = t.done(d, s); if (ok) n++; li.classList.toggle('done', ok); li.querySelector('.cli-tick')!.textContent = ok ? '✔' : ''; }
    score.textContent = `${n} of ${ts.length} done`; bar?.style.setProperty('--p', String(n / ts.length));
    try { const done = new Set<string>(JSON.parse(localStorage.getItem('cyberhub:cli-done') || '[]')); for (const t of ts) if (t.done(d, s)) done.add(`${kind}:${t.id}`); localStorage.setItem('cyberhub:cli-done', JSON.stringify([...done])); } catch { /* storage off */ }
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-dev]')) { const k = b.dataset.dev as Kind; const st = sessions.get(k) || ses(k); const c = TASKS[k].filter(t => t.done(st.dev, st)).length; b.querySelector('.cli-prog')!.textContent = `${c}/${TASKS[k].length}`; }
    updateLeds(); };
  const renderTasks = () => { tasksEl.replaceChildren(); for (const t of TASKS[kind]) { const li = el('li'); li.dataset.task = t.id;
      const head = el('div', 'cli-t'); head.append(el('span', 'cli-tick'), el('b', '', t.title)); li.append(head, el('p', 'cli-why', t.why));
      const det = el('details', 'cli-hint'); det.append(el('summary', 'label', 'Show the commands')); const codes = el('div', 'cli-codes');
      for (const c of t.hint) { const b = el('button', 'cli-code', c); b.type = 'button'; b.title = 'Put this command in the terminal'; b.addEventListener('click', () => { input.value = c.replace(/<[^>]+>/, ''); input.focus(); }); codes.append(b); }
      det.append(codes); li.append(det); tasksEl.append(li); }
    taskTitle.textContent = `Harden ${NAMES[kind][0]}`;
    attacksEl.replaceChildren(); for (const a of ATTACKS[kind]) { const b = el('button', 'cli-atk', a.name); b.type = 'button';
      b.addEventListener('click', () => { const r = a.run(ses(kind)); print(['', `--- Test: ${a.name} ---`], 'sys'); print(r.lines, 'sys'); print([r.verdict === 'blocked' ? '✔ Blocked by your configuration.' : '✖ The attack worked. Fix it, then try again.', ''], r.verdict === 'blocked' ? 'win' : 'err'); refresh(); });
      attacksEl.append(b); } };
  const show = (k: Kind) => { kind = k; for (const b of root.querySelectorAll<HTMLButtonElement>('[data-dev]')) b.setAttribute('aria-selected', String(b.dataset.dev === k));
    const u = new URL(location.href); u.searchParams.set('device', k); history.replaceState(null, '', u);
    title.textContent = `${NAMES[k][1]} · console`; out.replaceChildren(...(logs.get(k) || []));
    if (!logs.get(k)?.length) print([`${NAMES[k][1]} console. The last admin left it on factory-style settings with weak passwords.`, `Type ? for help. Start with: enable (the password is ${k === 'ap' ? 'Cisco' : 'cisco'}), then configure terminal.`, ''], 'sys');
    renderTasks(); setPrompt(); refresh(); mount3d(k); };
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-dev]')) b.addEventListener('click', () => show(b.dataset.dev as Kind));
  root.querySelector('#cli-reset')?.addEventListener('click', () => { const s = new IOS(kind); delete saved[kind]; store(saved); s.onChange = () => { saved[kind] = s.state(); store(saved); refresh(); }; sessions.set(kind, s); logs.set(kind, []); show(kind); input.focus(); });

  // ------------------------------------------------------------- 3D close-up with live port LEDs
  const canvas = root.querySelector<HTMLCanvasElement>('#cli-canvas'); let eng: Engine | null = null;
  const mount3d = (k: Kind) => { if (!canvas) return;
    try { if (!eng) { eng = new Engine(canvas, { mats: MATS, view: VIEWS[k], grid: 0, minDist: 20, maxDist: 200, minPitch: -1.3, maxPitch: 1.3 }); eng.animate = !eng.reduce; eng.onFrame = () => updateLeds(); }
      const { parts } = deviceParts(k); eng.parts = []; eng.gpu.clear(); eng.setParts(parts); eng.opts.view = VIEWS[k]; eng.view = { ...VIEWS[k], target: [...VIEWS[k].target] as V3 }; eng.kick(); }
    catch { canvas.closest('figure')?.classList.add('no-3d'); } };
  const updateLeds = () => { if (!eng) return; const s = ses(kind); const t = eng.time;
    const list = leds(s.dev).map((l, i) => { const w = ledPos(kind, l.name); if (!w || l.s === 'off' || l.s === 'down') return null; const p: V3 = kind === 'ap' ? [w[0] - AP_POS[0], w[1] - AP_POS[1], w[2] - AP_POS[2]] : w;
      const blink = l.s === 'up' && !eng!.reduce && Math.sin(t * (5 + (i % 7)) + i) > .82;
      let c: V3 = l.s === 'err' ? [1, .55, .12] : blink ? [.08, .3, .18] : [.25, .95, .55];
      if (kind === 'ap') { const d = s.dev, r = d.ifs.find(x => x.name === l.name)!; const open = r.ssids.some(n => !d.ssids[n]?.km) || /tkip/.test(r.cipher); c = open ? [1, .6, .15] : [.3, .62, .98]; }
      return { p, s: kind === 'ap' ? .9 : .34, c }; }).filter(Boolean) as { p: V3; s: number; c: V3 }[];
    eng.packets = list; };
  show(kind);
}
