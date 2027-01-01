// Ordered-dither primitives shared by the AMOLED backdrop and the Home wallpaper.
// An 8×8 Bayer matrix gives a tighter, more intentional halftone than the old
// 4×4 tile while compressing far better than random noise.

function buildBayer(size: number): Uint8Array {
  let matrix: number[][] = [[0]];
  let dim = 1;
  while (dim < size) {
    const next = Array.from({ length: dim * 2 }, () => new Array<number>(dim * 2).fill(0));
    for (let y = 0; y < dim; y++) {
      for (let x = 0; x < dim; x++) {
        const value = matrix[y][x] * 4;
        next[y][x] = value;
        next[y][x + dim] = value + 2;
        next[y + dim][x] = value + 3;
        next[y + dim][x + dim] = value + 1;
      }
    }
    matrix = next;
    dim *= 2;
  }
  return Uint8Array.from(matrix.flat());
}

export const BAYER8 = buildBayer(8);

export const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

export function bayerThreshold(x: number, y: number) {
  const index = (y & 7) * 8 + (x & 7);
  return (BAYER8[index] + 0.5) / 64;
}
