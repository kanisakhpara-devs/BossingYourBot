// STEP (ISO 10303-21) pruner: removes whole parts by name so huge assemblies fit OpenCascade's WASM memory.
// The goBILDA Starter Bot STEP is 420 MB, mostly threaded screws; occt-import-js (2 GB heap) reads it but has no
// memory left to triangulate. Dropping hardware here makes it fit.
//
// Model: each "#id=TYPE(...);" is an entity; "#n" inside it is a reference. A reference at the top attribute level
// is a required attribute; a reference inside a nested list "( … )" is a list member that can be dropped.
//   1. Seed: PRODUCT entities whose name matches.
//   2. Doom upward: an entity whose top-level attribute points at a doomed entity is doomed; doomed list members
//      are cut from their lists (colour/layer lists keep the rest).
//   3. Doom downward: a doomed part's shape representation and its items go too (but never a parent's, which is
//      linked through a "…WITH_TRANSFORMATION" relationship).
//   4. Keep what is reachable from the file's original roots that survived; everything else is orphaned geometry.

export interface StepEntities {
  text: string;
  /** Entity ids in file order. */
  ids: Int32Array;
  start: Int32Array;
  end: Int32Array;
  /** id → index into ids/start/end, or -1. */
  index: Int32Array;
  /** CSR of references: refsOf(i) = refs[refStart[i] .. refStart[i+1]) ; nested[k] = 1 when inside a list. */
  refStart: Int32Array;
  refs: Int32Array;
  nested: Uint8Array;
  /** Header text before the first entity, and footer after the last. */
  head: string;
  tail: string;
}

export function parseStep(text: string): StepEntities {
  const dataAt = text.indexOf('DATA;');
  if (dataAt < 0) throw new Error('Not a STEP file (no DATA section)');
  const ids: number[] = [];
  const start: number[] = [];
  const end: number[] = [];
  const refs: number[] = [];
  const nested: number[] = [];
  const refStart: number[] = [0];
  let i = dataAt + 5;
  const n = text.length;
  let lastEnd = i;
  for (;;) {
    // next entity: '#' at the start of a statement
    while (i < n && text.charCodeAt(i) !== 35 /* # */) {
      if (text.startsWith('ENDSEC', i)) break;
      i++;
    }
    if (i >= n || text.startsWith('ENDSEC', i)) break;
    const s = i;
    i++;
    let id = 0;
    while (text.charCodeAt(i) >= 48 && text.charCodeAt(i) <= 57) id = id * 10 + (text.charCodeAt(i++) - 48);
    let depth = 0;
    let inStr = false;
    for (; i < n; i++) {
      const c = text.charCodeAt(i);
      if (inStr) {
        if (c === 39 /* ' */) {
          if (text.charCodeAt(i + 1) === 39) i++;
          else inStr = false;
        }
        continue;
      }
      if (c === 39) inStr = true;
      else if (c === 40 /* ( */) depth++;
      else if (c === 41 /* ) */) depth--;
      else if (c === 35 /* # */) {
        let r = 0;
        while (text.charCodeAt(i + 1) >= 48 && text.charCodeAt(i + 1) <= 57)
          r = r * 10 + (text.charCodeAt(++i) - 48);
        refs.push(r);
        nested.push(depth >= 2 ? 1 : 0);
      } else if (c === 59 /* ; */ && depth === 0) break;
    }
    ids.push(id);
    start.push(s);
    end.push(++i);
    refStart.push(refs.length);
    lastEnd = i;
  }
  const maxId = ids.reduce((m, v) => Math.max(m, v), 0);
  const index = new Int32Array(maxId + 1).fill(-1);
  ids.forEach((id, k) => (index[id] = k));
  return {
    text,
    ids: Int32Array.from(ids),
    start: Int32Array.from(start),
    end: Int32Array.from(end),
    index,
    refStart: Int32Array.from(refStart),
    refs: Int32Array.from(refs),
    nested: Uint8Array.from(nested),
    head: text.slice(0, start[0] ?? dataAt + 5),
    tail: text.slice(lastEnd),
  };
}

/** Entity type, e.g. "PRODUCT"; for complex entities "(A(..)B(..))" all names joined with spaces. */
export function entityType(e: StepEntities, k: number): string {
  const body = e.text.slice(e.start[k]!, Math.min(e.end[k]!, e.start[k]! + 400));
  const eq = body.indexOf('=');
  const rest = body.slice(eq + 1).trimStart();
  if (!rest.startsWith('(')) return rest.slice(0, rest.indexOf('(')).trim();
  return [...rest.matchAll(/([A-Z_0-9]+)\s*\(/g)].map((m) => m[1]).join(' ');
}

/** PRODUCT('id','name',…) → name (falls back to id). */
function productName(e: StepEntities, k: number): string {
  const body = e.text.slice(e.start[k]!, e.end[k]!);
  const m = /PRODUCT\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/.exec(body);
  return m ? m[2] || m[1]! : '';
}

export interface PartStat {
  name: string;
  /** Number of entities reachable from the part's shape representation (its own geometry). */
  entities: number;
  /** Bytes of STEP text for that geometry. */
  bytes: number;
}

function reverseIndex(e: StepEntities) {
  const count = new Int32Array(e.ids.length + 1);
  for (const r of e.refs) {
    const k = e.index[r] ?? -1;
    if (k >= 0) count[k + 1]!++;
  }
  for (let k = 0; k < e.ids.length; k++) count[k + 1]! += count[k]!;
  const fill = count.slice();
  const from = new Int32Array(e.refs.length);
  const nestedFrom = new Uint8Array(e.refs.length);
  for (let k = 0; k < e.ids.length; k++) {
    for (let j = e.refStart[k]!; j < e.refStart[k + 1]!; j++) {
      const t = e.index[e.refs[j]!] ?? -1;
      if (t < 0) continue;
      const slot = fill[t]!++;
      from[slot] = k;
      nestedFrom[slot] = e.nested[j]!;
    }
  }
  return { start: count, from, nestedFrom };
}

/** Walks PRODUCT → … → SHAPE_DEFINITION_REPRESENTATION to find each product's own shape representation. */
function productShapes(e: StepEntities, types: string[]) {
  const rev = reverseIndex(e);
  const referrers = (k: number, type: string) => {
    const out: number[] = [];
    for (let j = rev.start[k]!; j < rev.start[k + 1]!; j++)
      if (types[rev.from[j]!]!.includes(type)) out.push(rev.from[j]!);
    return out;
  };
  const shapes = new Map<number, number[]>(); // product index → shape representation indices
  types.forEach((t, k) => {
    if (t !== 'PRODUCT') return;
    const reps: number[] = [];
    for (const pdf of referrers(k, 'PRODUCT_DEFINITION_FORMATION'))
      for (const pd of referrers(pdf, 'PRODUCT_DEFINITION'))
        for (const pds of referrers(pd, 'PRODUCT_DEFINITION_SHAPE'))
          for (const sdr of referrers(pds, 'SHAPE_DEFINITION_REPRESENTATION')) {
            const j = e.refStart[sdr]! + 1; // used_representation
            const rep = e.index[e.refs[j]!] ?? -1;
            if (rep >= 0) reps.push(rep);
          }
    shapes.set(k, reps);
  });
  return { rev, shapes };
}

export function partStats(e: StepEntities): PartStat[] {
  const types = Array.from(e.ids, (_, k) => entityType(e, k));
  const { shapes, rev } = productShapes(e, types);
  const seen = new Uint32Array(e.ids.length);
  let stamp = 0;
  const out: PartStat[] = [];
  for (const [p, reps] of shapes) {
    stamp++;
    let entities = 0;
    let bytes = 0;
    const stack = [...reps];
    // Follow SHAPE_REPRESENTATION_RELATIONSHIPs too: geometry usually hangs off a second representation.
    while (stack.length) {
      const k = stack.pop()!;
      if (seen[k] === stamp) continue;
      seen[k] = stamp;
      entities++;
      bytes += e.end[k]! - e.start[k]!;
      for (let j = e.refStart[k]!; j < e.refStart[k + 1]!; j++) {
        const t = e.index[e.refs[j]!] ?? -1;
        if (t >= 0 && seen[t] !== stamp) stack.push(t);
      }
      // A representation's geometry often sits in another representation joined by a plain relationship.
      for (let j = rev.start[k]!; j < rev.start[k + 1]!; j++) {
        const r = rev.from[j]!;
        const rt = types[r]!;
        if (
          rt.includes('SHAPE_REPRESENTATION_RELATIONSHIP') &&
          !rt.includes('WITH_TRANSFORMATION') &&
          seen[r] !== stamp
        )
          stack.push(r);
      }
    }
    out.push({ name: productName(e, p), entities, bytes });
  }
  return out;
}

export interface PruneResult {
  text: string;
  droppedProducts: string[];
  keptEntities: number;
  totalEntities: number;
}

export function pruneStep(e: StepEntities, drop: (productName: string) => boolean): PruneResult {
  const types = Array.from(e.ids, (_, k) => entityType(e, k));
  const { rev } = productShapes(e, types);
  const doomed = new Uint8Array(e.ids.length);
  const work: number[] = [];
  const doom = (k: number) => {
    if (doomed[k]) return;
    doomed[k] = 1;
    work.push(k);
  };
  const droppedProducts: string[] = [];
  types.forEach((t, k) => {
    if (t === 'PRODUCT' && drop(productName(e, k))) {
      droppedProducts.push(productName(e, k));
      doom(k);
    }
  });
  const isRepresentation = (t: string) =>
    /REPRESENTATION\b/.test(t) && !t.includes('RELATIONSHIP') && !t.includes('DEFINITION_REPRESENTATION');
  while (work.length) {
    const k = work.pop()!;
    // upward: whoever needs k as a plain attribute goes too
    for (let j = rev.start[k]!; j < rev.start[k + 1]!; j++) if (!rev.nestedFrom[j]) doom(rev.from[j]!);
    // downward
    const t = types[k]!;
    const own = (j: number) => e.index[e.refs[j]!] ?? -1;
    if (t === 'SHAPE_DEFINITION_REPRESENTATION') {
      const rep = own(e.refStart[k]! + 1);
      if (rep >= 0) doom(rep);
    } else if (t.includes('SHAPE_REPRESENTATION_RELATIONSHIP') && !t.includes('WITH_TRANSFORMATION')) {
      for (let j = e.refStart[k]!; j < e.refStart[k + 1]!; j++)
        if (own(j) >= 0 && isRepresentation(types[own(j)]!)) doom(own(j));
    } else if (isRepresentation(t)) {
      // Onshape gives many parts the same placement, so dooming one would take the others with it
      for (let j = e.refStart[k]!; j < e.refStart[k + 1]!; j++)
        if (e.nested[j] && own(j) >= 0 && types[own(j)] !== 'AXIS2_PLACEMENT_3D') doom(own(j));
    }
  }

  // Keep what survives and is reachable from the original roots.
  const keep = new Uint8Array(e.ids.length);
  const stack: number[] = [];
  for (let k = 0; k < e.ids.length; k++) if (rev.start[k + 1] === rev.start[k] && !doomed[k]) stack.push(k);
  while (stack.length) {
    const k = stack.pop()!;
    if (keep[k]) continue;
    keep[k] = 1;
    for (let j = e.refStart[k]!; j < e.refStart[k + 1]!; j++) {
      const t = e.index[e.refs[j]!] ?? -1;
      if (t >= 0 && !doomed[t] && !keep[t]) stack.push(t);
    }
  }

  const parts: string[] = [e.head];
  let keptEntities = 0;
  for (let k = 0; k < e.ids.length; k++) {
    if (!keep[k]) continue;
    keptEntities++;
    let body = e.text.slice(e.start[k]!, e.end[k]!);
    let cut = false;
    for (let j = e.refStart[k]!; j < e.refStart[k + 1]!; j++) {
      const t = e.index[e.refs[j]!] ?? -1;
      if (t >= 0 && doomed[t]) {
        body = body.replace(new RegExp(`#${e.refs[j]}(?!\\d)`), '@CUT@'); // '@' never appears in STEP outside strings
        cut = true;
      }
    }
    if (cut) body = body.replace(/\s*,\s*@CUT@|@CUT@\s*,\s*|@CUT@/g, '');
    parts.push(body, '\n');
  }
  parts.push(e.tail);
  return { text: parts.join(''), droppedProducts, keptEntities, totalEntities: e.ids.length };
}

/** Names of products that contain other products (assemblies). Dropping one drops everything inside it. */
export function assemblyNames(e: StepEntities): Set<string> {
  const out = new Set<string>();
  const ref = (k: number, n: number) => e.index[e.refs[e.refStart[k]! + n]!] ?? -1;
  for (let k = 0; k < e.ids.length; k++) {
    if (entityType(e, k) !== 'NEXT_ASSEMBLY_USAGE_OCCURRENCE') continue;
    const pd = ref(k, 0); // relating (parent) PRODUCT_DEFINITION
    const pdf = pd >= 0 ? ref(pd, 0) : -1;
    const product = pdf >= 0 ? ref(pdf, 0) : -1;
    if (product >= 0) out.add(productName(e, product));
  }
  return out;
}
