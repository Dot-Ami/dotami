import type { Tie } from "./model.ts";

/** A card on the map, in the map's own units. */
export const BOX = { width: 172, height: 64 };
/** Room left at the top and the left. */
const EDGE = 20;
export interface Spot {
  x: number;
  y: number;
}

const WIDE = BOX.width + 76;
const HIGH = BOX.height + 62;
/** The least room between two cards' corners. */
const ROOM = { wide: WIDE - 44, high: HIGH - 34 };
/** Groups sit side by side until they pass this, then start a new row. */
const PAGE = 960;
type Pair = readonly [number, number];

/**
 * Lays the map out: joined cards pull together, all cards push apart. Each joined group is drawn by
 * itself and the groups are set side by side, with the cards nobody has joined yet in rows under
 * them. The same case always gives the same map, because nothing in it is left to chance. A card that
 * already has its place keeps it, so adding one never shuffles the rest.
 */
export function layout(ids: string[], ties: Pick<Tie, "from" | "to">[], fixed: Readonly<Record<string, Spot>> = {}): Map<string, Spot> {
  const found = new Map<string, Spot>(ids.filter((id) => Object.hasOwn(fixed, id)).map((id) => [id, fixed[id]]));
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const t of ties) if (t.from !== t.to && next.has(t.from) && next.has(t.to)) next.get(t.from)!.push(t.to), next.get(t.to)!.push(t.from);

  // The joined groups, biggest first.
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const id of [...ids].sort()) {
    if (seen.has(id)) continue;
    const group = [id];
    seen.add(id);
    for (let i = 0; i < group.length; i++) for (const n of next.get(group[i])!) if (!seen.has(n)) seen.add(n), group.push(n);
    groups.push(group.sort());
  }
  const pairsOf = (group: string[]): Pair[] => {
    const index = new Map(group.map((id, i) => [id, i]));
    return ties.flatMap((t) => (t.from !== t.to && index.has(t.from) && index.has(t.to) ? [[index.get(t.from)!, index.get(t.to)!] as const] : []));
  };

  // New cards joined to placed ones go beside them. They must also keep clear of every other placed card.
  const started = groups.filter((g) => g.some((id) => found.has(id)) && g.some((id) => !found.has(id)));
  for (const group of started) {
    const near = [...group, ...[...found.keys()].filter((id) => !group.includes(id)).sort()];
    spread(near.map((id) => found.get(id) ?? null), pairsOf(near), 0).forEach((spot, i) => found.set(near[i], spot));
  }

  let [left, top, row] = [EDGE, EDGE, 0];
  if (found.size > 0) top = Math.max(...[...found.values()].map((s) => s.y)) + HIGH;
  const put = (group: string[], spots: Spot[]) => {
    const [width, height] = [Math.max(...spots.map((s) => s.x)) + BOX.width, Math.max(...spots.map((s) => s.y)) + BOX.height];
    if (left > EDGE && left + width > PAGE) [left, top, row] = [EDGE, top + row + 40, 0];
    group.forEach((id, i) => found.set(id, { x: Math.round(left + spots[i].x), y: Math.round(top + spots[i].y) }));
    left += width + 40;
    row = Math.max(row, height);
  };
  const fresh = groups.filter((g) => !g.some((id) => found.has(id)));
  for (const group of fresh.filter((g) => g.length > 1).sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]))) put(group, best(group.length, pairsOf(group)));
  const single = fresh.filter((g) => g.length === 1).flat();
  if (single.length > 0 && left > EDGE) [left, top, row] = [EDGE, top + row + 40, 0];
  for (const id of single) put([id], [{ x: 0, y: 0 }]);
  return new Map(ids.map((id) => [id, found.get(id)!]));
}

/** What fits on a laptop screen without sliding down. */
const SCREEN = 560;

/** Draws a group from a few starts, each one upright and on its side, and keeps the one with the fewest crossed lines that best fits a screen. */
function best(n: number, pairs: Pair[]): Spot[] {
  let kept: { spots: Spot[]; score: number } | null = null;
  for (let start = 0; start < (n <= 40 ? 6 : n <= 120 ? 2 : 1); start++) {
    const upright = spread(new Array<Spot | null>(n).fill(null), pairs, start);
    const [x, y] = [Float64Array.from(upright, (s) => (s.y / HIGH) * WIDE), Float64Array.from(upright, (s) => (s.x / WIDE) * HIGH)];
    settle(x, y, upright.map(() => false), { ...ROOM, edge: -Infinity });
    for (const loose of [upright, upright.map((_, i) => ({ x: Math.round(x[i]), y: Math.round(y[i]) }))]) {
      const [left, top] = [Math.min(...loose.map((s) => s.x)), Math.min(...loose.map((s) => s.y))];
      const spots = loose.map((s) => ({ x: s.x - left, y: s.y - top }));
      const [width, height] = [Math.max(...spots.map((s) => s.x)) + BOX.width, Math.max(...spots.map((s) => s.y)) + BOX.height];
      const score = crossings(spots, pairs) * 4 + (width / WIDE + height / HIGH) / 2 + Math.max(0, width - PAGE) / 60 + Math.max(0, height - SCREEN) / 60;
      if (!kept || score < kept.score) kept = { spots, score };
    }
  }
  return kept!.spots;
}

function crossings(spots: Spot[], pairs: Pair[]): number {
  if (pairs.length > 200) return 0;
  const side = (a: Spot, b: Spot, c: Spot) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  let n = 0;
  for (let i = 0; i < pairs.length; i++)
    for (let j = i + 1; j < pairs.length; j++) {
      const [[a, b], [c, d]] = [pairs[i], pairs[j]];
      if (a === c || a === d || b === c || b === d) continue;
      const [p, q, r, s] = [spots[a], spots[b], spots[c], spots[d]];
      if (side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)) n += 1;
    }
  return n;
}

/** How hard cards push apart, and how hard the middle holds them. Picked by measuring maps of 3 to 150 cards. */
const [PUSH, HOLD] = [0.2, 0.1];
/** Lets joined cards pull and all cards push until they settle. Placed cards push and pull, and don't move. */
function spread(held: (Spot | null)[], pairs: Pair[], start: number): Spot[] {
  const n = held.length;
  const placed = held.filter((h) => h !== null);
  const middle = placed.length > 0 ? { x: placed.reduce((s, a) => s + a.x, 0) / placed.length, y: placed.reduce((s, a) => s + a.y, 0) / placed.length } : { x: 0, y: 0 };
  // The best joined start in the middle of the spiral, so their neighbours aren't dragged across the map.
  const degree = held.map(() => 0);
  for (const [a, b] of pairs) [degree[a], degree[b]] = [degree[a] + 1, degree[b] + 1];
  const rank = held.map((_, i) => i).sort((a, b) => degree[b] - degree[a] || a - b);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  rank.forEach((i, place) => {
    const turn = (place + start * 0.37) * 2.399963 + start * 1.1; // the golden angle: no two on one spoke
    // A new card starts beside the one it is joined to, if that one has its place already.
    const beside = held[i] ? null : pairs.flatMap(([a, b]) => (a === i ? [held[b]] : b === i ? [held[a]] : [])).find((h) => h !== null);
    const [from, reach] = [beside ?? middle, beside ? 1 : Math.sqrt(place)];
    x[i] = held[i]?.x ?? from.x + Math.cos(turn) * reach * WIDE * 0.7;
    y[i] = held[i]?.y ?? from.y + Math.sin(turn) * reach * HIGH * 0.9;
  });
  const rounds = n > 150 ? 120 : 300;
  for (let round = 0; round < rounds; round++) {
    const cool = 1 - round / rounds;
    const [dx, dy] = [new Float64Array(n), new Float64Array(n)];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        // Measured in cards, so a card keeps as clear of the one beside it as of the one below.
        let [ax, ay] = [(x[i] - x[j]) / WIDE, (y[i] - y[j]) / HIGH];
        if (ax === 0 && ay === 0) [ax, ay] = [0.01 * (i + 1), 0.01];
        const near = Math.max(0.05, ax * ax + ay * ay);
        const push = PUSH / (near * Math.sqrt(near)); // Strong side by side, and nearly gone three cards away.
        dx[i] += ax * push;
        dy[i] += ay * push;
        dx[j] -= ax * push;
        dy[j] -= ay * push;
      }
      dx[i] -= ((x[i] - middle.x) / WIDE) * HOLD;
      dy[i] -= ((y[i] - middle.y) / HIGH) * HOLD * 1.6;
    }
    for (const [a, b] of pairs) {
      const [ax, ay] = [(x[a] - x[b]) / WIDE, (y[a] - y[b]) / HIGH];
      const pull = 0.25 * Math.max(0, Math.hypot(ax, ay) - 0.8);
      dx[a] -= ax * pull;
      dy[a] -= ay * pull;
      dx[b] += ax * pull;
      dy[b] += ay * pull;
    }
    for (let i = 0; i < n; i++) {
      if (held[i]) continue;
      const step = Math.hypot(dx[i], dy[i]);
      const most = Math.min(1, (0.6 * cool) / Math.max(step, 1e-9));
      x[i] += dx[i] * most * WIDE;
      y[i] += dy[i] * most * HIGH;
    }
  }
  settle(x, y, held.map((h) => h !== null), { ...ROOM, edge: placed.length > 0 ? EDGE : -Infinity });
  const spots = held.map((h, i) => h ?? { x: Math.round(x[i]), y: Math.round(y[i]) });
  if (placed.length === 0) return spots;
  // A new card can be boxed in by placed ones that won't move. It then takes the nearest free space.
  const taken = [...placed];
  spots.forEach((spot, i) => {
    if (held[i]) return;
    spots[i] = nearestFree(spot, taken);
    taken.push(spots[i]);
  });
  return spots;
}

function nearestFree(spot: Spot, taken: Spot[]): Spot {
  const free = (s: Spot) => s.x >= EDGE && s.y >= EDGE && taken.every((t) => Math.abs(t.x - s.x) >= ROOM.wide - 1 || Math.abs(t.y - s.y) >= ROOM.high - 1);
  if (free(spot)) return spot;
  // Every free space that touches a taken one starts at one of its sides, so the nearest is found among these.
  const across = [spot.x, EDGE, ...taken.flatMap((t) => [t.x - ROOM.wide, t.x + ROOM.wide])];
  const down = [spot.y, EDGE, ...taken.flatMap((t) => [t.y - ROOM.high, t.y + ROOM.high])];
  let [best, least]: [Spot, number] = [{ x: spot.x, y: Math.max(...taken.map((t) => t.y)) + ROOM.high }, Infinity];
  for (const x of across)
    for (const y of down) {
      const far = Math.hypot((x - spot.x) / WIDE, (y - spot.y) / HIGH);
      if (far < least && free({ x, y })) [best, least] = [{ x, y }, far];
    }
  return best;
}

/** Moves cards that still overlap just clear of each other, along whichever side is the shorter way out. */
function settle(x: Float64Array, y: Float64Array, held: boolean[], { wide, high, edge }: { wide: number; high: number; edge: number }) {
  for (let round = 0; round < 300; round++) {
    let moved = false;
    for (let i = 0; i < x.length; i++) if (!held[i]) [x[i], y[i]] = [Math.max(edge, x[i]), Math.max(edge, y[i])];
    for (let i = 0; i < x.length; i++)
      for (let j = i + 1; j < x.length; j++) {
        const [overX, overY] = [wide - Math.abs(x[i] - x[j]), high - Math.abs(y[i] - y[j])];
        if (overX <= 0.5 || overY <= 0.5 || (held[i] && held[j])) continue;
        moved = true;
        const share = held[i] ? 0 : held[j] ? 1 : 0.5;
        if (overX / wide < overY / high) {
          const way = x[i] < x[j] || (x[i] === x[j] && i < j) ? -1 : 1;
          x[i] += way * overX * share;
          x[j] -= way * overX * (1 - share);
        } else {
          const way = y[i] < y[j] || (y[i] === y[j] && i < j) ? -1 : 1;
          y[i] += way * overY * share;
          y[j] -= way * overY * (1 - share);
        }
      }
    if (!moved) return;
  }
}
