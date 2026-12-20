// Squarified treemap (Bruls, Huizing, van Wijk): tiles with areas in proportion to their values, laid out in rows
// that keep them as close to squares as they can be.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Placed<T> = Box & { value: number; data: T };

export const squarify = <T>(nodes: { value: number; data: T }[], box: Box): Placed<T>[] => {
  const positive = nodes.filter((n) => n.value > 0);
  const total = positive.reduce((s, n) => s + n.value, 0);
  if (!total || box.w <= 0 || box.h <= 0) return [];

  let { x, y, w, h } = box;
  let rest = positive.slice().sort((a, b) => b.value - a.value).map((n) => ({ ...n, area: (n.value / total) * box.w * box.h }));
  const out: Placed<T>[] = [];

  while (rest.length) {
    const side = Math.min(w, h);
    // The worst aspect ratio in a row laid along the shorter side
    const worst = (row: typeof rest) => {
      const sum = row.reduce((s, r) => s + r.area, 0);
      const max = Math.max(...row.map((r) => r.area));
      const min = Math.min(...row.map((r) => r.area));
      return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
    };
    let count = 1;
    while (count < rest.length && worst(rest.slice(0, count + 1)) <= worst(rest.slice(0, count))) count++;
    const row = rest.slice(0, count);
    const sum = row.reduce((s, r) => s + r.area, 0);

    if (w >= h) {
      // A column on the left
      const cw = sum / h;
      let cy = y;
      for (const r of row) {
        const rh = r.area / cw;
        out.push({ x, y: cy, w: cw, h: rh, value: r.value, data: r.data });
        cy += rh;
      }
      x += cw;
      w -= cw;
    } else {
      // A row on top
      const rh = sum / w;
      let cx = x;
      for (const r of row) {
        const rw = r.area / rh;
        out.push({ x: cx, y, w: rw, h: rh, value: r.value, data: r.data });
        cx += rw;
      }
      y += rh;
      h -= rh;
    }
    rest = rest.slice(count);
  }
  return out;
};
