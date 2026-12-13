// Browser events in, app actions out. The app owns what a click or key means on each screen;
// this file only turns raw events into a frame position and a named action.

import { FIELD } from './config.js';

/** Attach input to the canvas. `onAction(action)` receives {type, ...} objects. */
export function attachInput(canvas, onAction) {
  const state = { scale: 1, x: 0, y: 0 };

  function setView(scale, x, y) {
    state.scale = scale;
    state.x = x;
    state.y = y;
  }

  function framePoint(event) {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
    return {
      x: (px - state.x) / state.scale,
      y: (py - state.y) / state.scale,
    };
  }

  canvas.addEventListener('mousemove', (event) => {
    const point = framePoint(event);
    if (point.x < 0 || point.y < 0 || point.x > FIELD.width || point.y > FIELD.height) onAction({ type: 'hover', x: null, y: null });
    else onAction({ type: 'hover', x: point.x, y: point.y });
  });
  canvas.addEventListener('mouseleave', () => onAction({ type: 'hover', x: null, y: null }));
  canvas.addEventListener('click', (event) => {
    const point = framePoint(event);
    onAction({ type: 'click', x: point.x, y: point.y });
  });
  window.addEventListener('keydown', (event) => {
    const key = event.key;
    if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) event.preventDefault();
    onAction({ type: 'key', key: key.toLowerCase(), raw: key });
  });

  return { setView };
}
