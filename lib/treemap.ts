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
  let rest = positive
    .slice()
    .sort((a, b) => b.value - a.value)
    .map((n) => ({ ...n, area: (n.value / total) * box.w * box.h }));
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

// A treemap with one node in the bottom right corner, shaped like the box, whatever its value. The box is cut in exact rectangles,
// so no node is squeezed into a sliver beside it: a band along the bottom (or the right side, whichever leaves the thinnest tile
// thicker) holds the corner node and, before it, the smallest nodes that fit; the others fill the rest of the box.
export const squarifyWithCorner = <T>(nodes: { value: number; data: T }[], corner: { value: number; data: T }, box: Box): Placed<T>[] => {
  const others = nodes.filter((n) => n.value > 0).sort((a, b) => b.value - a.value);
  if (corner.value <= 0) return squarify(others, box);
  if (box.w <= 0 || box.h <= 0) return [];

  const bottom = cornerBand(others, corner, box);
  // The same along the right side: laid out in the transposed box, then transposed back
  const flip = <B extends Box>(b: B): B => ({ ...b, x: b.y, y: b.x, w: b.h, h: b.w });
  const right = cornerBand(others, corner, flip(box)).map(flip);
  const thinnest = (tiles: Box[]) => Math.min(...tiles.map((t) => Math.min(t.w, t.h)));
  return thinnest(right) > thinnest(bottom) ? right : bottom;
};

const cornerBand = <T>(others: { value: number; data: T }[], corner: { value: number; data: T }, box: Box): Placed<T>[] => {
  const total = others.reduce((s, n) => s + n.value, corner.value);
  const area = (value: number) => (value / total) * box.w * box.h;
  // The band's height if the corner node had the box's proportions
  const ideal = Math.sqrt((area(corner.value) * box.h) / box.w);
  let bandArea = area(corner.value);
  let cut = others.length;
  while (cut > 0 && bandArea + area(others[cut - 1].value) <= box.w * ideal) bandArea += area(others[--cut].value);
  const band = bandArea / box.w;
  const left = others.slice(cut);
  const leftW = (bandArea - area(corner.value)) / band;

  return [
    ...squarify(others.slice(0, cut), { x: box.x, y: box.y, w: box.w, h: box.h - band }),
    ...squarify(left, { x: box.x, y: box.y + box.h - band, w: leftW, h: band }),
    { x: box.x + leftW, y: box.y + box.h - band, w: box.w - leftW, h: band, value: corner.value, data: corner.data },
  ];
};
