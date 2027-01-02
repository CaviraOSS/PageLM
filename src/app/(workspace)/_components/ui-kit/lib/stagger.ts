// Copied from OrbUI (MIT): https://github.com/designeraashish/orbui — lib/stagger.ts
/**
 * Every modal, popup and dropdown loads its contents one by one: as the panel arrives, its rows fade in from a
 * light blur, moving the same way the panel does, one after another. The rows are found from the panel itself,
 * so no overlay has to mark them: its direct children, and inside any child that holds most of the panel (a
 * scrolling list, a body wrapper), that child's own rows instead.
 */

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const MAX = 10; // rows after this arrive with the tenth
const done = new WeakSet<HTMLElement>();
const shown = new WeakSet<HTMLElement>(); // rows already brought in

function stacked(el: HTMLElement, style: CSSStyleDeclaration) {
  if (el.children.length === 1) return true; // a plain wrapper
  if (style.display === "flex" || style.display === "inline-flex") return style.flexDirection.startsWith("column");
  if (style.display === "grid") return style.gridTemplateColumns.split(" ").length === 1;
  return style.display === "block" || style.display === "flow-root";
}

function rows(el: HTMLElement, panelH: number, depth: number, out: HTMLElement[]) {
  for (const child of Array.from(el.children) as HTMLElement[]) {
    if (out.length > 40) return;
    const style = getComputedStyle(child);
    if (style.display === "none" || style.position === "absolute" || style.position === "fixed") continue;
    if (child.offsetHeight === 0) continue;
    // Open up anything that holds a good part of the panel as a vertical stack: a body, a scrolling list
    const holds = child.offsetHeight > panelH * 0.3 && child.children.length > 0 && stacked(child, style);
    if (holds && depth < 4) rows(child, panelH, depth + 1, out);
    else out.push(child);
  }
}

/**
 * Ref for an overlay panel: staggers its rows in once, the first time it mounts.
 * `travel` is the rows' own move in px (positive rises, negative drops); `delay` waits for the panel to start;
 * `step` is the gap between rows (40ms). All in seconds.
 */
export function staggerRows(travel: number, delay: number, seconds: number, step = 0.04) {
  return (panel: HTMLDivElement | null) => {
    if (!panel || done.has(panel)) return;
    done.add(panel);
    const opened = performance.now();
    const run = () => {
      if (!panel.isConnected) return false;
      const list: HTMLElement[] = [];
      rows(panel, panel.offsetHeight || 1, 0, list);
      const fresh = list.filter((row) => !shown.has(row) && !row.contains(document.activeElement));
      if (fresh.length < 2) return false;
      // Content that arrived late (a lazy-loaded list) starts at once, still one by one
      const late = (performance.now() - opened) / 1000;
      const bottom = window.innerHeight;
      let i = 0;
      for (const row of fresh) {
        shown.add(row);
        if (row.getBoundingClientRect().top > bottom) continue; // off screen: just there
        row.animate(
          [
            { opacity: 0, transform: `translateY(${travel}px)`, filter: "blur(4px)" },
            { opacity: 1, transform: "none", filter: "blur(0px)" },
          ],
          { duration: seconds * 1000, delay: (Math.max(0, delay - late) + Math.min(i, MAX) * step) * 1000, easing: EASE, fill: "backwards" },
        );
        i++;
      }
      return true;
    };
    // Look now, then keep watching briefly: lists that load a moment later (lazy panels) stagger in as they land
    requestAnimationFrame(() => {
      run();
      let frame = 0;
      const watch = new MutationObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(run);
      });
      watch.observe(panel, { childList: true, subtree: true });
      setTimeout(() => watch.disconnect(), 2000);
    });
  };
}
