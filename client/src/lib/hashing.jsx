export function mulberry32(s) {
  let t = s >>> 0;
  return () => {
    t = (t + 0xa3c59ac3) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function mix32(v) {
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  return (v ^ (v >>> 16)) >>> 0;
}

function xorz(z, i, r) {
  let low;
  let high;
  if (r <= 4294967295n){
    low = Number(r) >>> 0;
    high = 0;
  } else {
    low = Number(r & 4294967295n) >>> 0;
    high = Number((r >> 32n) & 4294967295n) >>> 0;
    if (r > 18446744073709551615n) {
      const top = Number((r >> 64n) & 4294967295n) >>> 0;
      low = (low ^ Math.imul(top, 0x9e3779b1)) >>> 0;
      high = (high ^ Math.imul(top, 0x85ebca77)) >>> 0;
    }
  }
  z.low = (z.low ^ mix32((z.lsal[i] ^ low ^ Math.imul(high, 0x85ebca6b)) >>> 0)) >>> 0;
  z.high = (z.high ^ mix32((z.hsal[i] ^ high ^ Math.imul(low, 0xc2b2ae35)) >>> 0)) >>> 0;
}

export function hash(z, t) {
  const low = (z.low ^ z.lpos[t]) >>> 0;
  const high = (z.high ^ z.hpos[t]) >>> 0;
  return (BigInt(high) << 32n) | BigInt(low);
}

export function apply(action, remaining_steps) {
  if (action.returning) {
    remaining_steps[action.from] -= action.bounces;
    remaining_steps[action.partner] -= action.bounces;
  } else if (action.bounces > 0n) {
    remaining_steps[action.from] -= action.bounces;
    remaining_steps[action.to] -= action.bounces + 1n;
  } else {
    remaining_steps[action.to]--;
  }
}

export function applyh(action, remaining_steps, z) {
  let u, w, old_u, old_w, new_u, new_w;
  if (action.returning) {
    u = action.from;
    w = action.partner;
    old_u = remaining_steps[u];
    old_w = remaining_steps[w];
    new_u = old_u - action.bounces;
    new_w = old_w - action.bounces;
    remaining_steps[u] = new_u;
    remaining_steps[w] = new_w;
    xorz(z, u, old_u);
    if (new_u > 0n)
      xorz(z, u, new_u);
    xorz(z, w, old_w)
    if (new_w > 0n)
      xorz(z, w, new_w);
  } else if (action.bounces > 0n) {
    u = action.from;
    w = action.to;
    old_u = remaining_steps[u];
    old_w = remaining_steps[w];
    new_u = old_u - action.bounces;
    new_w = old_w - (action.bounces + 1n);
    remaining_steps[u] = new_u;
    remaining_steps[w] = new_w;
    xorz(z, u, old_u);
    if (new_u > 0n)
      xorz(z, u, new_u);
    xorz(z, w, old_w)
    if (new_w > 0n)
      xorz(z, w, new_w);
  } else {
    w = action.to;
    const old_w = remaining_steps[w];
    const new_w = old_w - 1n;
    remaining_steps[w] = new_w;
    xorz(z, w, old_w);
    if (new_w > 0n)
      xorz(z, w, new_w);
  }
}

export function zobrist(length, remaining_steps) {
  const zrng = mulberry32(0x9e3779b9);
  const next32 = () => ((zrng() * 4294967296) >>> 0);
  const lpos = new Uint32Array(length);
  const hpos = new Uint32Array(length);
  const lsal = new Uint32Array(length);
  const hsal = new Uint32Array(length);
  for (let i = 0; i < length; i++) {
    lpos[i] = next32();
    hpos[i] = next32();
    lsal[i] = next32();
    hsal[i] = next32();
  }
  const z = { lpos, hpos, lsal, hsal, low: 0, high: 0 };
  for (let i = 0; i < length; i++)
    if(remaining_steps[i] > 0n)
      xorz(z, i, remaining_steps[i]);
  return z;
}
