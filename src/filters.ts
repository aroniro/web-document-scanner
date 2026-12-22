export type Filter = "original" | "auto" | "gray" | "bw";

const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

export function applyFilter(data: Uint8ClampedArray, width: number, height: number, filter: Filter): void {
  if (filter === "original") return;
  if (filter === "gray") {
    for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = luma(data, i);
    return;
  }
  const background = estimateBackground(data, width, height);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const gain = 255 / Math.max(40, background(x, y));
      if (filter === "bw") {
        data[i] = data[i + 1] = data[i + 2] = luma(data, i) * gain > 190 ? 255 : 0;
      } else {
        // 조명을 나눠 없앤 뒤 대비를 조금 올린다.
        for (let k = 0; k < 3; k++) data[i + k] = (data[i + k] * gain - 128) * 1.15 + 128 + 6;
      }
    }
  }
}

/** 칸마다 밝은 쪽 값(종이색)을 뽑아 부드럽게 이은 조명 지도. */
function estimateBackground(data: Uint8ClampedArray, width: number, height: number) {
  const cell = Math.max(8, Math.ceil(Math.max(width, height) / 32));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const grid = new Float32Array(cols * rows);
  const histogram = new Uint32Array(256);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      histogram.fill(0);
      let count = 0;
      for (let y = r * cell; y < Math.min(height, (r + 1) * cell); y += 2) {
        for (let x = c * cell; x < Math.min(width, (c + 1) * cell); x += 2) {
          histogram[Math.round(luma(data, (y * width + x) * 4))]++;
          count++;
        }
      }
      let level = 255;
      for (let seen = 0; level > 0; level--) {
        seen += histogram[level];
        if (seen >= count * 0.1) break;
      }
      grid[r * cols + c] = level;
    }
  }
  // 큰 글자나 그림으로 어두운 칸은 이웃의 밝은 값으로 메운 뒤 평균을 낸다.
  const neighbors = (src: Float32Array, pick: (values: number[]) => number) =>
    src.map((_, i) => {
      const c = i % cols;
      const r = (i / cols) | 0;
      const values: number[] = [];
      for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++)
        for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) values.push(src[y * cols + x]);
      return pick(values);
    });
  const smooth = neighbors(
    neighbors(grid, (v) => Math.max(...v)),
    (v) => v.reduce((a, b) => a + b, 0) / v.length,
  );
  return (x: number, y: number) => {
    const gx = Math.min(cols - 1, Math.max(0, x / cell - 0.5));
    const gy = Math.min(rows - 1, Math.max(0, y / cell - 0.5));
    const x0 = gx | 0;
    const y0 = gy | 0;
    const x1 = Math.min(cols - 1, x0 + 1);
    const y1 = Math.min(rows - 1, y0 + 1);
    const top = smooth[y0 * cols + x0] * (1 - gx + x0) + smooth[y0 * cols + x1] * (gx - x0);
    const bottom = smooth[y1 * cols + x0] * (1 - gx + x0) + smooth[y1 * cols + x1] * (gx - x0);
    return top * (1 - gy + y0) + bottom * (gy - y0);
  };
}
