export function activeStepScrollLeft(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  activeLeft: number,
  activeRight: number,
  inset = 8,
): number {
  if (scrollWidth <= clientWidth) return scrollLeft;
  const leftEdge = scrollLeft + inset;
  const rightEdge = scrollLeft + clientWidth - inset;
  if (activeLeft >= leftEdge && activeRight <= rightEdge) return scrollLeft;
  const target = activeLeft < leftEdge ? activeLeft - inset : activeRight - clientWidth + inset;
  return Math.max(0, Math.min(scrollWidth - clientWidth, target));
}
