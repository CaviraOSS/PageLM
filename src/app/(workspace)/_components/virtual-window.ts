export interface VirtualWindowRange {
  startIndex: number;
  endIndex: number;
  topSpacer: number;
  bottomSpacer: number;
  totalHeight: number;
}

export function computeVirtualWindow(params: {
  count: number;
  estimateSize: number;
  measuredSizes?: ReadonlyMap<number, number>;
  scrollOffset: number;
  viewportHeight: number;
  overscan?: number;
}): VirtualWindowRange {
  const { count, estimateSize, measuredSizes, scrollOffset, viewportHeight, overscan = 6 } = params;
  if (count <= 0) {
    return { startIndex: 0, endIndex: -1, topSpacer: 0, bottomSpacer: 0, totalHeight: 0 };
  }
  const safeEstimate = Math.max(16, estimateSize);
  const safeViewport = Math.max(safeEstimate, viewportHeight || 640);
  const safeOffset = Math.max(0, scrollOffset);

  const offsets = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) {
    const h = measuredSizes?.get(i) ?? safeEstimate;
    offsets[i + 1] = offsets[i] + Math.max(8, h);
  }
  const totalHeight = offsets[count];

  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (offsets[mid + 1] <= safeOffset) low = mid + 1;
    else high = mid;
  }
  const firstVisible = low;

  const maxVisibleOffset = safeOffset + safeViewport;
  let lastVisible = firstVisible;
  while (lastVisible < count - 1 && offsets[lastVisible] < maxVisibleOffset) {
    lastVisible++;
  }

  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(count - 1, lastVisible + overscan);
  const topSpacer = Math.round(offsets[startIndex]);
  const bottomSpacer = Math.max(0, Math.round(totalHeight - offsets[endIndex + 1]));

  return {
    startIndex,
    endIndex,
    topSpacer,
    bottomSpacer,
    totalHeight: Math.round(totalHeight),
  };
}
