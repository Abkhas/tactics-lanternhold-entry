// Drawing primitives shared by every screen: text, panels, bars, chips, arrows and the unit
// glyphs. Each unit class has its own silhouette, so the sides and roles read at a glance.

import { FONT, MONO, PALETTE } from './config.js';

const fontCache = new Map();

/** Text with a cached font string. */
export function text(ctx, value, x, y, size, color, align = 'left', weight = '600', family = FONT) {
  const key = `${weight} ${size} ${family}`;
  if (!fontCache.has(key)) fontCache.set(key, `${weight} ${size}px ${family}`);
  ctx.font = fontCache.get(key);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y);
}

/** A filled rectangle with an optional border. */
export function box(ctx, x, y, w, h, fill, stroke = null, lineWidth = 2, radius = 8) {
  ctx.beginPath();
  if (radius > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/** A horizontal bar: track, fill, and the label centred on it. */
export function bar(ctx, x, y, w, h, ratio, fill, track = '#26303d', label = null, size = 18, color = PALETTE.text) {
  box(ctx, x, y, w, h, track, null, 0, h / 2);
  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped > 0) box(ctx, x, y, Math.max(h, w * clamped), h, fill, null, 0, h / 2);
  if (label) text(ctx, label, x + w / 2, y + h / 2 + size * 0.36, size, color, 'center', '700', MONO);
}

/** Break text into lines that fit maxWidth, at most maxLines (the last line gets an ellipsis). */
export function wrap(ctx, value, maxWidth, size, weight = '500', maxLines = 2, family = FONT) {
  const key = `${weight} ${size} ${family}`;
  if (!fontCache.has(key)) fontCache.set(key, `${weight} ${size}px ${family}`);
  ctx.save();
  ctx.font = fontCache.get(key);
  const words = value.split(' ');
  const lines = [];
  let line = '';
  let index = 0;
  while (index < words.length) {
    const next = line ? `${line} ${words[index]}` : words[index];
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = '';
      if (lines.length === maxLines) break;
    } else {
      line = next;
      index += 1;
    }
  }
  if (lines.length < maxLines && line) {
    lines.push(line);
    line = '';
  }
  ctx.restore();
  // Words cut off by the line limit are marked, never silently dropped.
  if (line || index < words.length) lines[lines.length - 1] = `${lines[lines.length - 1]} ...`;
  return lines;
}

/** A small rounded label. */
export function chip(ctx, label, x, y, size, fg, bg, border = null) {
  const width = ctx.measureText ? measure(ctx, label, size) + 20 : label.length * size * 0.62 + 20;
  box(ctx, x, y, width, size + 12, bg, border, 2, 6);
  text(ctx, label, x + width / 2, y + size + 1, size, fg, 'center', '700', MONO);
  return width;
}

function measure(ctx, label, size) {
  const key = `700 ${size} ${MONO}`;
  if (!fontCache.has(key)) fontCache.set(key, `${key}`);
  ctx.save();
  ctx.font = fontCache.get(key);
  const width = ctx.measureText(label).width;
  ctx.restore();
  return width;
}

/** A line with an arrowhead, for intent and attack direction. */
export function arrow(ctx, x1, y1, x2, y2, color, width = 3) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 10 * Math.cos(angle - 0.45), y2 - 10 * Math.sin(angle - 0.45));
  ctx.lineTo(x2 - 10 * Math.cos(angle + 0.45), y2 - 10 * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
}

/**
 * A unit's token at (cx, cy), radius r: a filled silhouette in its side's colour with a dark
 * outline and a white glyph. Every class has its own shape.
 */
export function unitGlyph(ctx, cls, side, cx, cy, r, dim = false) {
  const squad = side === 'squad';
  const main = dim ? '#55606e' : squad ? PALETTE.squad : PALETTE.cinder;
  const dark = squad ? PALETTE.squadDark : PALETTE.cinderDark;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.ink;
  ctx.fillStyle = main;
  ctx.beginPath();
  if (cls === 'vanguard' || cls === 'brute') {
    // A shield: square with a pointed base.
    const n = cls === 'brute' ? 6 : 4;
    for (let index = 0; index < n; index += 1) {
      const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (cls === 'lancer' || cls === 'wisp') {
    // A diamond, tall for the lancer, small for the wisp.
    const k = cls === 'wisp' ? 0.62 : 1;
    ctx.moveTo(0, -r * k);
    ctx.lineTo(r * 0.8 * k, 0);
    ctx.lineTo(0, r * k);
    ctx.lineTo(-r * 0.8 * k, 0);
    ctx.closePath();
  } else if (cls === 'weaver') {
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  } else if (cls === 'raider') {
    ctx.moveTo(0, -r);
    ctx.lineTo(r, r * 0.8);
    ctx.lineTo(-r, r * 0.8);
    ctx.closePath();
  } else if (cls === 'archer') {
    ctx.moveTo(0, r);
    ctx.lineTo(r, -r * 0.8);
    ctx.lineTo(-r, -r * 0.8);
    ctx.closePath();
  } else {
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  // The inner mark: a small dark shape that differs by class.
  ctx.fillStyle = dim ? '#2b313a' : dark;
  ctx.beginPath();
  if (cls === 'vanguard') ctx.rect(-r * 0.16, -r * 0.5, r * 0.32, r);
  else if (cls === 'lancer') ctx.rect(-r * 0.1, -r * 0.6, r * 0.2, r * 1.2);
  else if (cls === 'weaver') ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
  else if (cls === 'archer') ctx.rect(-r * 0.45, -r * 0.2, r * 0.9, r * 0.25);
  else if (cls === 'brute') ctx.rect(-r * 0.35, -r * 0.35, r * 0.7, r * 0.7);
  else if (cls === 'raider') ctx.arc(0, r * 0.15, r * 0.25, 0, Math.PI * 2);
  else ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
