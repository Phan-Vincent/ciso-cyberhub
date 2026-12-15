// Geometry for the Hardware Atlas, in centimetres. Built from boxes and cylinders so it stays small
// and original. Part ids match the inventory written by hub/atlas.py (a test keeps them in sync).
import type { Part, Prim, Mat, V3, View } from './hw3d.js';

export const MATS: Record<string, Mat> = {
  steel: { c: [.19, .21, .25] }, panel: { c: [.15, .17, .21] }, dark: { c: [.09, .1, .12] }, pcb: { c: [.05, .15, .25] },
  chip: { c: [.06, .07, .09] }, alu: { c: [.36, .4, .46] }, silver: { c: [.5, .54, .6] }, sled: { c: [.12, .14, .17] },
  gold: { c: [.62, .5, .24] }, port: { c: [.05, .2, .36] }, led: { c: [.3, .62, .98], e: 1.6 }, ledg: { c: [.25, .9, .55], e: 1.3 },
  amber: { c: [.95, .62, .2], e: 1.2 }, glass: { c: [.1, .16, .22] }, cable: { c: [.12, .3, .5] }, white: { c: [.74, .77, .8] }, white2: { c: [.62, .66, .7], e: .22 },
};
const box = (p: V3, s: V3, m?: string, r?: V3): Prim => ({ k: 'box', p, s, m, r });
const cyl = (p: V3, r: number, h: number, ax: 'x' | 'y' | 'z', m?: string, seg?: number): Prim => ({ k: 'cyl', p, r, h, ax, m, seg });
const range = (n: number) => [...Array(n).keys()];

/* ------------------------------------------------------------------ 2U server */
export const SERVER_VIEWS: Record<string, View> = {
  studio: { yaw: Math.PI + .62, pitch: .42, dist: 118, target: [0, 3, 2] },
  front: { yaw: Math.PI, pitch: .12, dist: 92, target: [0, 4.4, -20] },
  rear: { yaw: .35, pitch: .2, dist: 92, target: [0, 4.4, 22] },
  top: { yaw: Math.PI + .001, pitch: 1.42, dist: 120, target: [0, 2, 2] },
  board: { yaw: Math.PI + .5, pitch: .78, dist: 64, target: [0, 1.5, 4] },
};

export function serverParts(): Part[] {
  const P: Part[] = [];
  P.push({ id: 'chassis', mat: 'steel', prims: [
    box([0, .15, 0], [44, .3, 70]), box([-21.85, 4.3, 0], [.3, 8, 70]), box([21.85, 4.3, 0], [.3, 8, 70]),
    box([-22.6, 4.4, -34.6], [1.2, 8.8, .8]), box([22.6, 4.4, -34.6], [1.2, 8.8, .8]), box([0, 8.25, -15.5], [43.4, .5, .8]),
    box([-7, 6.6, 35.2], [30, 4.4, .3]), box([-.4, 2.4, 35.2], [16.8, 4.2, .3]), box([15, 2.2, 35.2], [14, 4, .3]), box([15, 7.7, 35.2], [14, 2.2, .3]),
    box([18, 7.4, 0], [1, 1.2, 1], 'chip'), box([21.5, 4.4, -2], [.2, 1, 40], 'alu'), box([-21.5, 4.4, -2], [.2, 1, 40], 'alu')] });
  P.push({ id: 'cover', mat: 'panel', ex: [0, 26, 0], prims: [box([0, 8.65, 0], [44, .3, 70]), box([0, 8.82, 26], [16, .05, 8], 'steel')] });
  P.push({ id: 'bezel', mat: 'panel', ex: [0, 0, -16], prims: [
    box([0, 8.2, -35.3], [41, 1.2, .6]), box([0, .6, -35.3], [41, 1.2, .6]), box([-19.3, 4.4, -35.3], [3.6, 6.4, .6]), box([19.3, 4.4, -35.3], [3.6, 6.4, .6]),
    cyl([-19.3, 6.3, -35.7], .6, .3, 'z', 'led', 16), box([-19.3, 4.6, -35.66], [.7, .35, .1], 'ledg'), box([-19.3, 2.6, -35.68], [1.5, .55, .2], 'chip'),
    box([19.3, 6.3, -35.66], [1.6, .9, .1], 'dark'), cyl([19.3, 2.8, -35.7], .45, .3, 'z', 'alu', 12)] });
  const sledX = range(12).map(i => -15.125 + i * 2.75);
  P.push({ id: 'drives', mat: 'sled', ex: [0, 0, -26], prims: sledX.flatMap(x => [
    box([x, 4.4, -28.2], [2.4, 6.2, 13.6]), box([x, 4.4, -35.2], [2.45, 6.4, .5], 'alu'), box([x, 5.9, -35.52], [1.5, 1.6, .25], 'dark'),
    box([x, 7.1, -35.5], [.6, .3, .12], 'led'), box([x, 2.2, -35.5], [1.6, .2, .1], 'steel')]) });
  P.push({ id: 'backplane', mat: 'pcb', ex: [0, 13, -4], prims: [box([0, 4.4, -20.7], [36, 6.6, .25]), ...sledX.map(x => box([x, 4.4, -20.95], [1.6, .8, .4], 'chip'))] });
  const fanX = [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5];
  P.push({ id: 'fanframes', grp: 'fans', mat: 'dark', ex: [0, 18, 0], prims: fanX.flatMap(x => [
    box([x, 7.55, -14], [6.6, .5, 3.8]), box([x, 1.25, -14], [6.6, .5, 3.8]), box([x - 3.05, 4.4, -14], [.5, 6.3, 3.8]), box([x + 3.05, 4.4, -14], [.5, 6.3, 3.8]),
    box([x, 4.4, -12.2], [.3, 5.6, .2], 'steel'), box([x, 4.4, -12.2], [5.6, .3, .2], 'steel')]) });
  fanX.forEach((x, i) => P.push({ id: 'fan' + i, grp: 'fans', mat: 'alu', ex: [0, 18, 0], spin: { c: [x, 4.4, -14], ax: 'z', speed: 9 + i * .7 }, prims: [
    cyl([x, 4.4, -14], 1.1, 2.6, 'z', 'chip', 18), ...range(7).map(k => { const a = k / 7 * Math.PI * 2; return box([x + Math.cos(a) * 1.95, 4.4 + Math.sin(a) * 1.95, -14], [1.9, .85, .18], 'steel', [.55, 0, a]); })] }));
  P.push({ id: 'board', mat: 'pcb', prims: [
    box([0, .45, 11], [41, .24, 44]), box([0, .72, -4.5], [3.2, .3, 3.2], 'chip'), box([0, .9, -4.5], [2.4, .1, 2.4], 'silver'),
    ...[-9, 9].flatMap(cx => range(6).map(j => box([cx - 4.5 + j * 1.8, 1.05, -.4], [1.2, .95, 1.2], 'silver'))),
    ...range(10).map(j => box([-18 + j * 1.2, .7, 31], [.6, .5, .6], 'chip')), box([-6, .62, 20], [10, .1, .3], 'gold'), box([6, .62, 18], [.3, .1, 12], 'gold')] });
  const cpuX = [-9, 9];
  P.push({ id: 'cpu', mat: 'chip', ex: [0, 9, 0], prims: cpuX.flatMap(cx => [box([cx, .75, 6], [7, .3, 7.6]), box([cx, 1.02, 6], [5.4, .28, 5.8], 'silver'), box([cx - 2.2, 1.18, 3.6], [.5, .05, .5], 'gold')]) });
  P.push({ id: 'coolers', mat: 'alu', ex: [0, 17, 0], prims: cpuX.flatMap(cx => [box([cx, 1.55, 6], [8.6, .7, 8.6], 'silver'), ...range(17).map(j => box([cx - 4.16 + j * .52, 4.2, 6], [.16, 4.6, 8.6]))]) });
  const dimmX = cpuX.flatMap(cx => [-1, 1].flatMap(sd => range(4).map(k => cx + sd * (5.2 + k * 1.0))));
  P.push({ id: 'ram', mat: 'pcb', ex: [0, 12, 0], prims: dimmX.flatMap(x => [box([x, 2.35, 6], [.22, 3.1, 13.3]), box([x, .82, 6], [.3, .2, 12.6], 'gold'),
    ...range(5).flatMap(c => [box([x - .17, 2.6, .9 + c * 2.55], [.12, 1.1, 1.8], 'chip'), box([x + .17, 2.6, .9 + c * 2.55], [.12, 1.1, 1.8], 'chip')]),
    box([x, .75, -1.3], [.9, .7, .5], 'dark'), box([x, .75, 13.3], [.9, .7, .5], 'dark')]) });
  P.push({ id: 'firmware', mat: 'chip', ex: [0, 8, 0], prims: [box([-3.2, .66, -7], [1.1, .24, .8]), box([-3.2, .8, -7], [.5, .05, .3], 'silver'), ...range(4).flatMap(j => [box([-3.6 + j * .26, .58, -7.45], [.08, .08, .2], 'gold'), box([-3.6 + j * .26, .58, -6.55], [.08, .08, .2], 'gold')])] });
  P.push({ id: 'tpm', mat: 'pcb', ex: [0, 10, 0], prims: [box([-15, 1.9, -6.5], [2.8, 2.4, .16]), box([-15, 2.1, -6.62], [1.1, 1.1, .12], 'chip'), box([-15, .75, -6.5], [2.2, .45, .45], 'dark'), box([-15, 1.1, -6.58], [2, .12, .05], 'gold')] });
  P.push({ id: 'cmos', mat: 'silver', ex: [0, 7, 0], prims: [cyl([-11.5, .78, -9], 1.0, .32, 'y', 'silver', 22), cyl([-11.5, .66, -9], 1.15, .14, 'y', 'dark', 22)] });
  P.push({ id: 'bmc', mat: 'chip', ex: [0, 9, 0], prims: [box([4.2, .75, -7], [1.7, .3, 1.7]), box([4.2, .92, -7], [1.1, .05, 1.1], 'led'), box([6.4, .68, -7], [.9, .2, 1.2]),
    box([-6.2, 1.5, 35.15], [1.7, 1.4, 1.2], 'port'), box([-6.8, 2.05, 35.78], [.35, .22, .05], 'ledg'), box([-5.6, 2.05, 35.78], [.35, .22, .05], 'amber')] });
  P.push({ id: 'nic', mat: 'pcb', ex: [0, 11, 8], prims: [box([14.5, 3.4, 28.5], [.3, 5.4, 4], 'pcb'), box([13, 5.3, 24.5], [10, .18, 18]), box([13, 5.5, 21.5], [2.6, .25, 2.6], 'chip'),
    box([13, 6.0, 21.5], [3.2, .8, 3.2], 'alu'), box([13, 5.3, 34.95], [10, 2.6, .25], 'steel'), box([11.2, 5.5, 35.35], [1.6, 1.2, 1], 'dark'), box([14.6, 5.5, 35.35], [1.6, 1.2, 1], 'dark'),
    box([11.2, 6.3, 35.86], [.3, .15, .05], 'led'), box([14.6, 6.3, 35.86], [.3, .15, .05], 'led'), box([17, 4.7, 25], [.6, .3, 10], 'gold')] });
  P.push({ id: 'psu', mat: 'panel', ex: [0, 0, 24], prims: [-18.6, -12].flatMap(x => [box([x, 2.4, 25.2], [6.2, 4.1, 19.6]), box([x + 2.3, 2.4, 35.5], [.7, 2.8, 1], 'alu'),
    cyl([x - .4, 2.4, 35.08], 1.5, .14, 'z', 'dark', 20), box([x - 2.3, 1.2, 35.1], [1.2, 1, .28], 'chip'), box([x - 2.3, 3.4, 35.1], [.4, .3, .1], 'ledg')]) });
  P.push({ id: 'ports', mat: 'chip', ex: [0, 0, 12], prims: [box([1.4, 1.6, 35.4], [1.2, .55, .55]), box([3, 1.6, 35.4], [1.2, .55, .55]), box([6.4, 1.6, 35.4], [3.2, 1.1, .5], 'port'),
    box([10.2, 1.6, 35.4], [2.8, 1, .5], 'port'), box([-1.6, 1.7, 35.4], [1.6, 1.3, .6], 'port'), box([-3.4, 1.7, 35.4], [1.6, 1.3, .6], 'port'),
    box([-19.3, 2.6, -35.72], [1.5, .55, .2], 'chip')] });
  return P;
}

/* ------------------------------------------------------------------ 42U network rack */
// Front panels follow real equipment layouts: port counts, groupings and positions are accurate to
// common 1U/2U gear, without copying any one vendor's design.
export const U = 4.445; // one rack unit in cm
export const RACK_VIEWS: Record<string, View> = {
  studio: { yaw: Math.PI + .55, pitch: .16, dist: 500, target: [0, 112, 0] },
  front: { yaw: Math.PI, pitch: .05, dist: 450, target: [0, 105, 0] },
  top: { yaw: Math.PI + .25, pitch: .32, dist: 175, target: [0, 168, -20] },
  core: { yaw: Math.PI + .35, pitch: .12, dist: 160, target: [0, 108, -10] },
  bottom: { yaw: Math.PI + .4, pitch: .15, dist: 170, target: [0, 45, -10] },
  wifi: { yaw: Math.PI + .9, pitch: .25, dist: 260, target: [-30, 190, -30] },
};
export type Style = 'patch' | 'mgr' | 'router' | 'fw' | 'core' | 'access' | 'lb' | 'oob' | 'server' | 'storage' | 'backup' | 'ups';
export type Dev = { id: string; u: number; h: number; style: Style };
export const RACK: Dev[] = [
  { id: 'patch', u: 42, h: 1, style: 'patch' }, { id: 'cabling', u: 41, h: 1, style: 'mgr' }, { id: 'router', u: 40, h: 1, style: 'router' },
  { id: 'firewall', u: 37, h: 2, style: 'fw' }, { id: 'core', u: 36, h: 1, style: 'core' }, { id: 'cabling', u: 35, h: 1, style: 'mgr' },
  { id: 'access', u: 34, h: 1, style: 'access' }, { id: 'lb', u: 33, h: 1, style: 'lb' }, { id: 'oob', u: 32, h: 1, style: 'oob' },
  { id: 'web', u: 27, h: 2, style: 'server' }, { id: 'app', u: 25, h: 2, style: 'server' }, { id: 'db', u: 23, h: 2, style: 'server' }, { id: 'siem', u: 20, h: 2, style: 'server' },
  { id: 'storage', u: 15, h: 4, style: 'storage' }, { id: 'backup', u: 12, h: 2, style: 'backup' }, { id: 'ups', u: 1, h: 4, style: 'ups' },
];
const W = 48.3, D = 75, BASE = 6; // 19-inch panel width, device depth, plinth height
const FZ = -D / 2 - .4; // centre of each 0.8 cm face plate
export const devY = (d: Dev) => BASE + (d.u - 1) * U + d.h * U / 2;
const uy = (u: number) => BASE + (u - 1) * U + U / 2; // centre of one unit
export const AP_POS: V3 = [-58, 224, -58];
/** Where a device's cable leaves its front panel (right-hand side, towards the cable manager). */
export const portOf = (id: string): V3 => { if (id === 'ap') return [AP_POS[0], AP_POS[1] + 2, AP_POS[2]];
  const d = RACK.find(r => r.id === id)!; const x = d.style === 'access' ? 18.2 : d.style === 'core' ? 16 : d.style === 'patch' ? 17 : 19; return [-x, devY(d), FZ - .9]; };
/** Front-panel point for an IOS interface, for the live port LEDs of the CLI lab. */
export function ledPos(dev: 'router' | 'switch' | 'ap', name: string, y0 = 0): V3 | null { const q = ledDesign(dev, name, y0); return q && dev !== 'ap' ? [-q[0], q[1], q[2]] : q; }
function ledDesign(dev: 'router' | 'switch' | 'ap', name: string, y0: number): V3 | null {
  if (dev === 'switch') { let m = /^GigabitEthernet1\/0\/(\d+)$/.exec(name); if (m) { const n = +m[1] - 1, c = n >> 1, r = n & 1; return [portX(c), y0 + (r ? -1.38 : 1.38), FZ - .56]; }
    m = /^TenGigabitEthernet1\/1\/(\d+)$/.exec(name); if (m) return [17.1 + (+m[1] - 1) * 1.45, y0 + 1.2, FZ - .56]; return null; }
  if (dev === 'router') { const m = /^GigabitEthernet0\/0\/(\d)$/.exec(name); if (m) return [-15.6 + +m[1] * 1.7, y0 + 1.25, FZ - .56]; if (name === 'GigabitEthernet0') return [19.6, y0 + 1.25, FZ - .56]; return null; }
  const m = /^Dot11Radio(\d)$/.exec(name); if (m) return [AP_POS[0] + (+m[1] ? .9 : -.9), AP_POS[1] - 2.15, AP_POS[2] - 8.6]; return null; }
const portX = (c: number) => -18.3 + c * 1.4 + Math.floor(c / 6) * .55;
// face-plate helpers: f = proud of the plate, h = flush detail (holes, labels, LEDs)
const f = (x: number, y: number, w: number, h: number, m: string, d = .35): Prim => box([x, y, FZ - .4 - d / 2], [w, h, d], m);
const h = (x: number, y: number, w: number, hh: number, m: string): Prim => box([x, y, FZ - .43], [w, hh, .06], m);
const rj = (x: number, y: number): Prim[] => [h(x, y, 1.18, 1.0, 'chip'), h(x, y - .25, .5, .32, 'dark')];
const sfp = (x: number, y: number, w = 1.32, hh = .95): Prim[] => [h(x, y, w, hh, 'steel'), h(x, y, w - .3, hh - .32, 'chip')];
const led = (x: number, y: number, m = 'ledg'): Prim => h(x, y, .34, .22, m);
const ears = (yc: number, hh: number): Prim[] => [box([-23.2, yc, FZ], [2, hh, .9], 'steel'), box([23.2, yc, FZ], [2, hh, .9], 'steel')];
const plate = (yc: number, n: number, m = 'panel'): Prim[] => { const hh = n * U - .3; return [box([0, yc, 0], [44, hh, D], 'steel'), box([0, yc, FZ], [44.4, hh, .8], m), ...ears(yc, hh)]; };

/** Front panels are designed as seen from the front, then mirrored into model space (the viewer's right is -x). */
const mirror = (ps: Prim[]): Prim[] => ps.map(p => ({ ...p, p: [-p.p[0], p.p[1], p.p[2]] as V3 }));
function face(d: Dev): Prim[] { return mirror(faceDesign(d)); }
function faceDesign(d: Dev): Prim[] {
  const y = devY(d), pr: Prim[] = [];
  if (d.style === 'patch') { pr.push(box([0, y, FZ + 3], [44.4, U - .3, 6], 'steel'), box([0, y, FZ], [44.4, U - .3, .8], 'dark'), ...ears(y, U - .3));
    for (let i = 0; i < 24; i++) { const x = -17.4 + i * 1.45 + Math.floor(i / 6) * .5; pr.push(...rj(x, y - .25), h(x, y + 1.25, 1.1, .45, 'silver')); } }
  if (d.style === 'mgr') { pr.push(box([0, y, FZ], [44.4, U - .5, .8], 'dark'), ...ears(y, U - .5)); for (let i = 0; i < 7; i++) pr.push(f(-18 + i * 6, y, 1.2, U - 1.2, 'steel', 5)); }
  if (d.style === 'router') { pr.push(...plate(y, 1));
    pr.push(led(-21.2, y + .9), led(-21.2, y + .2, 'led'), led(-21.2, y - .5));
    for (let k = 0; k < 3; k++) pr.push(...rj(-15.6 + k * 1.7, y - .25), led(-15.6 + k * 1.7, y + 1.25));
    for (const x of [-4.5, 6.5]) pr.push(h(x, y, 9.6, 3.2, 'steel'), h(x, y, 9.0, 2.7, 'dark'), h(x - 4.2, y, .4, .4, 'silver'), h(x + 4.2, y, .4, .4, 'silver'));
    pr.push(...rj(13.4, y - .25), h(13.4, y + 1.2, 1.1, .3, 'port'), ...rj(15.1, y - .25), h(16.7, y - .3, .9, .5, 'chip'), h(18.0, y - .3, 1.2, .55, 'chip'), ...rj(19.6, y - .25), led(19.6, y + 1.25)); }
  if (d.style === 'fw') for (const u of [d.u + 1, d.u]) { const yc = uy(u); pr.push(...plate(yc, 1));
    pr.push(h(-17, yc, 6.4, 2.2, 'glass'), h(-17, yc + .3, 4.8, .35, 'led'), led(-12.6, yc + .9), led(-12.6, yc + .1, 'led'), led(-12.6, yc - .7, u === d.u ? 'amber' : 'ledg'));
    for (let k = 0; k < 8; k++) pr.push(...rj(-8.4 + (k >> 1) * 1.5, yc + ((k & 1) ? -.6 : .6) - .1));
    for (let k = 0; k < 2; k++) pr.push(...sfp(-1.6 + k * 1.6, yc + .2)); pr.push(...rj(4.5, yc - .1), h(4.5, yc + 1.2, 1.1, .3, 'port'), ...rj(6.2, yc - .1), h(8.2, yc - .2, 1.2, .55, 'chip')); }
  if (d.style === 'core') { pr.push(...plate(y, 1)); pr.push(led(-21.2, y + .9), led(-21.2, y + .1, 'led'), led(-21.2, y - .7));
    for (let c = 0; c < 12; c++) for (let r = 0; r < 2; r++) pr.push(...sfp(-17.2 + c * 1.5 + Math.floor(c / 6) * .4, y + (r ? -.62 : .62)));
    for (let k = 0; k < 4; k++) pr.push(...sfp(3.8 + k * 2.4, y, 2.1, 1.3)); pr.push(...rj(16, y - .1), ...rj(17.7, y - .1), h(19.6, y - .2, .9, .5, 'chip')); }
  if (d.style === 'access') { pr.push(...plate(y, 1)); pr.push(led(-21.4, y + 1.2), led(-20.6, y + 1.2, 'led'), led(-21.4, y + .6), led(-20.6, y + .6, 'amber'), cyl([-21, y - .3, FZ - .5], .3, .3, 'z', 'alu', 10), ...rj(-21, y - 1.25).map(p => ({ ...p })));
    for (let c = 0; c < 24; c++) for (let r = 0; r < 2; r++) pr.push(...rj(portX(c), y + (r ? -.62 : .62) - (r ? .05 : 0)));
    for (let k = 0; k < 4; k++) pr.push(...sfp(17.1 + k * 1.45, y + .1)); pr.push(h(19.3, y - 1.4, 5.8, .3, 'steel'), h(22.15, y + .5, .5, .5, 'chip')); }
  if (d.style === 'lb') { pr.push(...plate(y, 1)); pr.push(h(-15, y, 9, 2.2, 'glass'), h(-15, y + .3, 6, .35, 'led'), led(-9, y + .8), led(-9, y));
    for (let k = 0; k < 4; k++) pr.push(...rj(-4 + k * 1.5, y)); for (let k = 0; k < 2; k++) pr.push(...sfp(3 + k * 1.6, y)); pr.push(...rj(8.5, y), h(10.5, y - .2, 1.2, .55, 'chip')); }
  if (d.style === 'oob') { pr.push(...plate(y, 1)); pr.push(led(-21.2, y + .9), led(-21.2, y + .1, 'led'));
    for (let c = 0; c < 12; c++) for (let r = 0; r < 2; r++) pr.push(...rj(-15 + c * 1.4 + Math.floor(c / 6) * .5, y + (r ? -.62 : .62)));
    for (let k = 0; k < 2; k++) pr.push(...sfp(5 + k * 1.6, y)); pr.push(...rj(12, y - .1), h(12, y + 1.2, 1.1, .3, 'port')); }
  if (d.style === 'server' || d.style === 'backup' || d.style === 'storage') { const n = d.h, rows = d.style === 'storage' ? 6 : 3; pr.push(...plate(y, n, 'dark'));
    for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) { const x = -15.3 + c * 10.2, yy = y + ((rows - 1) / 2 - r) * 2.75;
      pr.push(h(x, yy, 10, 2.55, 'sled'), h(x - .4, yy - .9, 8.4, .35, 'alu'), led(x + 4.3, yy + .7, 'led'), led(x + 4.3, yy + .15, d.style === 'backup' ? 'amber' : 'ledg')); }
    pr.push(cyl([-23.2, y + n * U / 2 - 1.6, FZ - .6], .45, .3, 'z', 'led', 12), led(-23.2, y), led(-23.2, y - .7, 'led'), h(23.2, y + .6, .7, 1.1, 'port'), h(23.2, y - .9, .6, 1.0, 'chip')); }
  if (d.style === 'ups') { const yu = BASE + U * 3, yb = BASE + U; pr.push(...plate(yu, 2), ...plate(yb, 2, 'dark'));
    pr.push(h(-12, yu + .8, 8, 2.8, 'glass'), h(-12, yu + 1.2, 6, .4, 'ledg'), h(-12, yu + .4, 4.5, .3, 'led'));
    for (let k = 0; k < 3; k++) pr.push(cyl([-5 + k * 1.6, yu + .8, FZ - .55], .45, .3, 'z', 'alu', 12));
    for (let k = 0; k < 18; k++) { pr.push(h(2 + k * 1.1, yu, .5, 6.6, 'chip')); pr.push(h(-19 + k * 2.2, yb, .9, 6.8, 'chip')); } }
  return pr;
}

export function rackParts(): Part[] {
  const P: Part[] = []; const H = 42 * U;
  P.push({ id: 'frame', mat: 'steel', prims: [
    ...[-1, 1].flatMap(sx => [-1, 1].map(sz => box([sx * 28, H / 2 + BASE, sz * 48], [3, H + 2, 3]))),
    box([0, BASE / 2, 0], [60, BASE, 100], 'dark'), box([0, H + BASE + 1.5, 0], [60, 3, 100], 'dark'),
    ...[-1, 1].flatMap(sx => [box([sx * 23.8, H / 2 + BASE, -38.6], [1.8, H, 1.2], 'alu'), box([sx * 23.8, H / 2 + BASE, 40], [1.8, H, 1.2], 'alu')]),
    ...range(42).flatMap(i => [-1, 1].flatMap(sx => [0, 1, 2].map(k => box([sx * 23.8, BASE + i * U + .6 + k * 1.59, -39.25], [.55, .55, .1], 'chip')))),
    box([-31, H / 2 + BASE, -30], [4, H, 10], 'dark'), ...range(14).map(i => box([-31, BASE + 6 + i * 13, -35.2], [5, 1.2, .3], 'steel')),
    box([24, H / 2 + BASE, 46], [4.5, H * .8, 3.5], 'panel'), box([24, BASE + 150, 44.1], [2.6, 2.2, .2], 'glass'), ...range(16).map(i => box([24, BASE + 30 + i * 7.2, 44.1], [2, 1.6, .25], 'chip'))] });
  const used = new Set<number>(); for (const d of RACK) for (let k = 0; k < d.h; k++) used.add(d.u + k);
  const blanks = range(42).map(i => i + 1).filter(u => !used.has(u));
  P.push({ id: 'blank', mat: 'dark', prims: blanks.flatMap(u => [box([0, uy(u), FZ + .1], [44.4, U - .35, .6]), ...ears(uy(u), U - .35)]) });
  const byId = new Map<string, Prim[]>(); for (const d of RACK) byId.set(d.id, [...(byId.get(d.id) || []), ...face(d)]);
  for (const [id, prims] of byId) P.push({ id, mat: 'steel', prims });
  // ceiling-mounted access point on a ceiling grid section, cabled to switch port 24
  const [ax, ay, az] = AP_POS;
  P.push({ id: 'ap', mat: 'white', prims: [box([ax, ay + 6.5, az], [62, .6, 62], 'dark'), ...[-31, 0, 31].flatMap(o => [box([ax + o, ay + 5.9, az], [.8, .6, 62], 'steel'), box([ax, ay + 5.9, az + o], [62, .6, .8], 'steel')]),
    box([ax, ay + 4.3, az], [10, 2.2, 10], 'steel'), cyl([ax, ay, az], 11.5, 3.6, 'y', 'white', 40), cyl([ax, ay - 1.85, az], 10.8, .2, 'y', 'white2', 40), cyl([ax, ay - 2.0, az - 8.6], .9, .1, 'y', 'led', 16)] });
  return P;
}

/** A single device, centred at the origin, for the CLI lab close-up. */
export function deviceParts(dev: 'router' | 'switch' | 'ap'): { parts: Part[]; y0: number } {
  if (dev === 'ap') { const all = rackParts().find(p => p.id === 'ap')!; return { parts: [{ ...all, prims: all.prims.slice(-3).map((p, k) => ({ ...p, m: k === 2 ? 'dark' : p.m, p: [p.p[0] - AP_POS[0], p.p[1] - AP_POS[1], p.p[2] - AP_POS[2]] as V3 })) }], y0: 0 }; }
  const d = RACK.find(r => r.style === (dev === 'switch' ? 'access' : 'router'))!; const y = devY(d);
  return { parts: [{ id: dev, mat: 'steel', prims: face(d).map(p => ({ ...p, p: [p.p[0], p.p[1] - y, p.p[2]] as V3 })) }], y0: 0 };
}
