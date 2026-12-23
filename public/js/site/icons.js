// Inline SVG icons for public pages. Decorative by default: the button or link carries the label.
const PATHS = {
  external: 'M7 17 17 7M8 7h9v9',
  download: 'M12 4v12m-5-5 5 5 5-5M5 20h14',
  back: 'M19 12H5m6-6-6 6 6 6',
  prev: 'm15 18-6-6 6-6',
  next: 'm9 18 6-6-6-6',
  close: 'M6 6l12 12M18 6 6 18',
  expand: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7',
  collapse: 'M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7',
  check: 'm5 12 5 5 9-10',
};

export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [key, value] of Object.entries({ class: 'ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) {
    svg.setAttribute(key, value);
  }
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.appendChild(path);
  return svg;
}
