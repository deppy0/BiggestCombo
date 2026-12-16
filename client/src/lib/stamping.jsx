export function cbfs(length) {
  return {
    queue: new Int32Array(length),
    depth: new Int32Array(length),
    seen: new Int32Array(length),
    stamp: 0,
  }
}

export function csplice(length) {
  return {
    visited: new Int32Array(length),
    prev: new Int32Array(length),
    stamp: 0,
  }
}

export function stamp(x) {
  x.stamp++;
  if (x.stamp >= 0x7fffffff) {
    if (x.seen)
      x.seen.fill(0);
    if (x.visited)
      x.visited.fill(0);
    x.stamp = 1;
  }
  return x.stamp;
}
