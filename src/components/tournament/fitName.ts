// Measure after insertion. A template ref can run before the grid has a width.
function fitName(element: HTMLElement) {
  element.style.fontSize = '';
  if (element.scrollWidth > element.clientWidth) {
    element.style.fontSize = `${(element.clientWidth - 2) / element.scrollWidth}em`;
  }
}
export const vFitName = { mounted: fitName, updated: fitName };
