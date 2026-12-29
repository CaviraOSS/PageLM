// The original PageLM material renderer: ordered texture over moving edge blooms.
// Yeah, it's basically fancy math for a background nobody stares at directly,
// but it's our fancy math so don't go "simplifying" the numbers without eyes.
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const colors: Record<string, number[]> = {
  blue: [87, 131, 255],
  silver: [185, 187, 199],
  amber: [235, 157, 72],
  violet: [158, 113, 240],
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function paintMaterial(
  canvas: HTMLCanvasElement,
  kind: string,
  time: number,
  strength: number,
  color: string,
  preview = false,
  lite = false,
) {
  const w = canvas.width;
  const h = canvas.height;
  const context = canvas.getContext('2d');
  if (!context || !w || !h) return;

  const ctx = context;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  if (strength <= 0) return;

  const col = colors[color] || colors.blue;
  const t = time * 0.001;
  const drift = 0.043 * Math.sin(t * 0.22);
  const shift = 0.052 * Math.cos(t * 0.18);
  const x1 = 0.98 + drift;
  const y1 = 0.1 + shift;
  const x2 = 0.9 - drift * 0.65;
  const y2 = 0.98 - shift * 0.7;
  const pxScale = preview ? 0.92 : 1;
  const pxOffset = preview ? 0.13 : 0;

  // A low-light bloom at the edges, never a filled nav panel or page-wide wash.
  // Keep the middle dark or the actual text turns into an unreadable fucking mess.
  function bloom(x: number, y: number, rx: number, ry: number, amount: number) {
    ctx.save();
    ctx.translate(((x - pxOffset) / pxScale) * w, y * h);
    ctx.scale((rx * w) / pxScale, ry * h);

    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const tint = col;
    const k = amount * strength;
    g.addColorStop(0, `rgba(${tint.join(',')},${k})`);
    g.addColorStop(0.38, `rgba(${tint.join(',')},${k * 0.61})`);
    g.addColorStop(0.74, `rgba(${tint.join(',')},${k * 0.15})`);
    g.addColorStop(1, `rgba(${tint.join(',')},0)`);

    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  bloom(x1, y1, 0.48, 0.61, 0.13);
  bloom(x2, y2, 0.34, 0.43, 0.065);

  const step = preview ? 2 : lite ? 8 : 4;
  const buckets = Array.from({ length: 13 }, (): number[] => []);

  // yeah idk wtf does this do claude wrote it
  // I *think* it walks the pixel grid, computes two soft light blobs plus a
  // curved ridge, then dumps the result into luminance buckets for the
  // dither/glass/grain passes. When it looks wrong, blame the ridge constants
  // and not me.
  for (let y = 0, yi = 0; y < h; y += step, yi++) {
    const ny = y / h;
    const dy = (ny - y1) / 0.34;
    const dy2 = (ny - y2) / 0.28;
    const vertical = dy * dy;
    const vertical2 = dy2 * dy2;

    for (let x = 0, xi = 0; x < w; x += step, xi++) {
      const px = (x / w) * pxScale + pxOffset;
      const dx = (px - x1) / 0.34;
      const dx2 = (px - x2) / 0.2;
      const d1 = Math.exp(-(dx * dx + vertical));
      const d2 = Math.exp(-(dx2 * dx2 + vertical2));

      // Slightly curved spreading illumination with multiple dimensions, not a
      // flat circular blob. The central reading column stays pitch black.
      const curve = ny - (0.13 + 0.58 * (1 - px) * (1 - px) + shift * 0.65);
      const ridge = Math.exp((-curve * curve) / 0.025);
      const density = clamp(d1 * (0.68 + 0.24 * ridge) + d2 * 0.36);
      const threshold = (bayer[(yi % 4) * 4 + (xi % 4)] + 0.5) / 16;

      let value = 0;

      if (kind === 'dither') {
        if (threshold < density * 0.72) value = density * (0.31 + 0.08 * ridge);
      } else if (kind === 'glass') {
        const stripe = Math.pow(
          0.5 + 0.5 * Math.cos((px + ny * 0.37 + drift) * 96),
          7,
        );
        value = ridge * (0.07 + 0.38 * stripe) * d1 + d2 * 0.065;
      } else if (kind === 'grain') {
        const hash = ((xi * 73 + yi * 137 + xi * yi * 13) % 101) / 101;
        value = density * (0.035 + 0.19 * hash);
      } else {
        const stripe = Math.pow(
          0.5 + 0.5 * Math.cos((px + ny * 0.33 + drift) * 82),
          7,
        );
        value = density * (0.045 + ridge * stripe * 0.24);
        if (threshold < density * 0.55) value += density * 0.075;
      }

      const bucket = Math.min(12, Math.round(value * strength * 30));
      if (bucket > 0) buckets[bucket].push(x, y);
    }
  }

  for (let i = 1; i < 13; i++) {
    if (!buckets[i].length) continue;

    // Color is added in the texture pass rather than overwriting the bloom.
    ctx.fillStyle = `rgba(${col.join(',')},${i / 30})`;
    ctx.beginPath();

    const side =
      kind === 'dither' ? step * 0.62 : kind === 'grain' ? step * 0.76 : step;
    const inset = (step - side) * 0.5;

    for (let k = 0; k < buckets[i].length; k += 2) {
      ctx.rect(buckets[i][k] + inset, buckets[i][k + 1] + inset, side, side);
    }
    ctx.fill();
  }
}
