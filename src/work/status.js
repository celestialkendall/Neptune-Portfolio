import { esc } from './tech.js';

// Built-in statuses, each a two-colour gradient.
export const PRESETS = [
  { id: 'not-started', label: 'Not Started', colors: ['#9CA3AF', '#E5E7EB'] },
  { id: 'planning', label: 'Planning', colors: ['#C084FC', '#818CF8'] },
  { id: 'in-progress', label: 'In Progress', colors: ['#38BDF8', '#818CF8'] },
  { id: 'completed', label: 'Completed', colors: ['#34D399', '#A3E635'] },
  { id: 'delayed', label: 'Delayed', colors: ['#FBBF24', '#F87171'] },
  { id: 'on-hold', label: 'On Hold', colors: ['#FDE68A', '#FB923C'] },
  { id: 'maintained', label: 'Maintained', colors: ['#2DD4BF', '#38BDF8'] },
  { id: 'archived', label: 'Archived', colors: ['#94A3B8', '#E2E8F0'] },
  { id: 'cancelled', label: 'Cancelled', colors: ['#FB7185', '#C026D3'] },
];
const byId = new Map(PRESETS.map((p) => [p.id, p]));

/** { preset } or { label, colors[1..4], angle } → { label, colors, angle } */
export function resolveStatus(ref) {
  if (!ref) return null;
  if (ref.preset) {
    const p = byId.get(ref.preset);
    return p ? { label: p.label, colors: p.colors, angle: 90 } : null;
  }
  if (!ref.label) return null;
  return { label: ref.label, colors: ref.colors?.length ? ref.colors : ['#ffffff'], angle: ref.angle ?? 90 };
}

export function gradientCSS({ colors, angle = 90 }) {
  const c = colors.length === 1 ? [colors[0], colors[0]] : colors;
  return `linear-gradient(${angle}deg, ${c.join(', ')})`;
}

/** Gradient-text status pill with a matching gradient dot and hairline border. */
export function statusHTML(ref) {
  const s = resolveStatus(ref);
  if (!s) return '';
  const g = gradientCSS(s);
  return `<span class="status" style="--g:${esc(g)}"><i class="status__dot"></i><span class="status__text">${esc(s.label)}</span></span>`;
}
