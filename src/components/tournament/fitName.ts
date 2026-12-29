// Measure after insertion. A template ref can run before the grid has a width.
export function fitName(element: HTMLElement) {
  element.style.fontSize = '';
  if (element.scrollWidth > element.clientWidth) {
    // The champion has its own headline size, independent of the parent font.
    const size = Number.parseFloat(getComputedStyle(element).fontSize);
    element.style.fontSize = `${size * (element.clientWidth - 2) / element.scrollWidth}px`;
  }
}
export const vFitName = { mounted: fitName, updated: fitName };
