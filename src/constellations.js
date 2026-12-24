/**
 * Stylised star figures used on the Star Atlas and in the completion rite.
 * Coordinates are normalised 0..1; `size` is relative star magnitude (1–3).
 */
export const CONSTELLATIONS = {
  Lyra: {
    stars: [[0.56, 0.10, 3], [0.42, 0.46, 2], [0.66, 0.56, 1.6], [0.58, 0.82, 1.8], [0.30, 0.72, 1.4], [0.22, 0.52, 1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]],
  },
  Gemini: {
    stars: [[0.30, 0.12, 3], [0.68, 0.18, 3], [0.28, 0.40, 1.8], [0.64, 0.44, 1.8], [0.62, 0.64, 1.5], [0.56, 0.86, 1.6], [0.16, 0.60, 1.4], [0.14, 0.84, 1.6], [0.78, 0.66, 1.2], [0.84, 0.86, 1.5]],
    edges: [[0, 2], [2, 3], [3, 1], [2, 6], [6, 7], [3, 4], [4, 5], [4, 8], [8, 9]],
  },
  Auriga: {
    stars: [[0.30, 0.10, 3], [0.58, 0.24, 1.8], [0.76, 0.50, 1.6], [0.56, 0.80, 1.8], [0.28, 0.72, 1.4], [0.12, 0.46, 1.5], [0.44, 0.50, 1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 6], [6, 3]],
  },
  Orion: {
    stars: [[0.30, 0.14, 3], [0.68, 0.20, 2.2], [0.22, 0.34, 1.2], [0.78, 0.38, 1.2], [0.44, 0.48, 1.8], [0.52, 0.50, 2], [0.60, 0.52, 1.8], [0.34, 0.86, 1.8], [0.72, 0.84, 3]],
    edges: [[0, 2], [2, 4], [0, 1], [1, 3], [3, 6], [4, 5], [5, 6], [4, 7], [6, 8], [7, 8]],
  },
  Cassiopeia: {
    stars: [[0.12, 0.38, 2.2], [0.30, 0.22, 2.6], [0.46, 0.54, 2.6], [0.64, 0.24, 2.4], [0.84, 0.44, 2.2], [0.38, 0.74, 1], [0.74, 0.72, 1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  Draco: {
    stars: [[0.16, 0.20, 1.8], [0.38, 0.12, 1.6], [0.60, 0.20, 2.6], [0.54, 0.38, 1.8], [0.32, 0.42, 1.5], [0.22, 0.60, 1.6], [0.38, 0.74, 1.8], [0.60, 0.74, 2], [0.78, 0.60, 2.2], [0.70, 0.46, 1.4], [0.84, 0.36, 1.2], [0.88, 0.20, 1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11]],
  },
  Delphinus: {
    stars: [[0.42, 0.30, 2.2], [0.54, 0.22, 1.8], [0.62, 0.36, 2], [0.50, 0.46, 1.8], [0.74, 0.50, 1.4], [0.84, 0.66, 1.8], [0.66, 0.62, 1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [4, 6]],
  },
  Perseus: {
    stars: [[0.20, 0.20, 1.8], [0.56, 0.28, 3], [0.72, 0.44, 1.6], [0.66, 0.62, 1.4], [0.38, 0.62, 2.8], [0.28, 0.82, 1.6], [0.50, 0.84, 1.2], [0.86, 0.60, 1]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [4, 6], [2, 7]],
  },
  Aquila: {
    stars: [[0.52, 0.44, 3], [0.34, 0.34, 2], [0.20, 0.24, 1.6], [0.68, 0.36, 1.8], [0.84, 0.24, 1.6], [0.72, 0.58, 1.8], [0.86, 0.72, 1.4], [0.46, 0.64, 1.4], [0.38, 0.82, 1.6], [0.34, 0.52, 1.2], [0.20, 0.64, 1]],
    edges: [[0, 1], [1, 2], [0, 3], [3, 4], [0, 5], [5, 6], [0, 7], [7, 8], [0, 9], [9, 10]],
  },
  'Corona Borealis': {
    stars: [[0.14, 0.58, 1.8], [0.24, 0.40, 1.4], [0.40, 0.28, 2.6], [0.58, 0.28, 1.8], [0.74, 0.40, 1.6], [0.84, 0.58, 2], [0.76, 0.78, 1.4], [0.62, 0.86, 1], [0.44, 0.84, 1.2]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]],
  },
  Andromeda: {
    stars: [[0.12, 0.26, 2], [0.30, 0.36, 1.8], [0.48, 0.48, 2.2], [0.64, 0.60, 2.8], [0.82, 0.74, 2.2], [0.58, 0.30, 1.6], [0.72, 0.18, 1.4], [0.62, 0.82, 1.4], [0.44, 0.70, 1.2]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6], [3, 7], [2, 8]],
  },
  Ophiuchus: {
    stars: [[0.50, 0.14, 2.2], [0.32, 0.32, 1.8], [0.68, 0.32, 1.8], [0.22, 0.48, 1.6], [0.78, 0.50, 1.6], [0.42, 0.58, 1.8], [0.58, 0.58, 1.8], [0.36, 0.82, 2], [0.66, 0.84, 2], [0.66, 0.46, 1.2], [0.16, 0.68, 1.2]],
    edges: [[0, 1], [0, 2], [1, 3], [2, 4], [1, 5], [2, 6], [5, 6], [5, 7], [6, 8], [3, 10], [4, 9]],
  },
};

/** Return a small inline SVG star-figure (no glow filters; colour via currentColor). */
export function constellationIcon(name, className = 'constellation-icon') {
  const c = CONSTELLATIONS[name] || CONSTELLATIONS.Lyra;
  const W = 200, H = 130, padX = 22, padY = 14;
  const px = (v) => (padX + v * (W - padX * 2)).toFixed(1);
  const py = (v) => (padY + v * (H - padY * 2)).toFixed(1);
  const lines = c.edges
    .map(([a, b]) => `<line x1="${px(c.stars[a][0])}" y1="${py(c.stars[a][1])}" x2="${px(c.stars[b][0])}" y2="${py(c.stars[b][1])}"/>`)
    .join('');
  const stars = c.stars
    .map(([x, y, s]) => `<circle cx="${px(x)}" cy="${py(y)}" r="${(0.85 + s * 0.62).toFixed(2)}" class="${s >= 2.6 ? 'is-bright' : ''}"/>`)
    .join('');
  return `<svg class="${className}" viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true" focusable="false"><g class="constellation-lines">${lines}</g><g class="constellation-stars">${stars}</g></svg>`;
}

/**
 * Larger animated star-figure for the completion rite. Each star and line gets
 * an inline animation delay so the figure draws itself in.
 */
export function constellationRite(name) {
  const c = CONSTELLATIONS[name] || CONSTELLATIONS.Lyra;
  const W = 560, H = 340, padX = 58, padY = 34;
  const px = (v) => (padX + v * (W - padX * 2)).toFixed(1);
  const py = (v) => (padY + v * (H - padY * 2)).toFixed(1);
  const lines = c.edges
    .map(([a, b], i) => `<line x1="${px(c.stars[a][0])}" y1="${py(c.stars[a][1])}" x2="${px(c.stars[b][0])}" y2="${py(c.stars[b][1])}" style="--d:${(0.25 + i * 0.11).toFixed(2)}s"/>`)
    .join('');
  const stars = c.stars
    .map(([x, y, s], i) => {
      const r = (1.7 + s * 1.25).toFixed(2);
      const bright = s >= 2.5 ? ' is-bright' : '';
      return `<g class="rite-star${bright}" style="--d:${(0.15 + i * 0.1).toFixed(2)}s;--x:${px(x)};--y:${py(y)}"><circle cx="${px(x)}" cy="${py(y)}" r="${(s * 6 + 12).toFixed(1)}" class="rite-halo"/><circle cx="${px(x)}" cy="${py(y)}" r="${r}" class="rite-core"/><path d="M ${px(x)} ${py(y)} l 0 0" class="rite-spark" /></g>`;
    })
    .join('');
  return `<svg class="constellation-rite" viewBox="0 0 ${W} ${H}" role="img" aria-label="${name} constellation"><g class="rite-lines">${lines}</g><g class="rite-stars">${stars}</g></svg>`;
}
