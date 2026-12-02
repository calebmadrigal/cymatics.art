import { TAU, MAX_RESONATORS, validate_resonator } from './cymatics.js';
import { validate_source } from './cellular.js';
// Sample by distance along each stroke, independently of pointer-event frequency.
// Stop at the budget so very small spacing cannot allocate an unbounded list.
export function freehand_points(strokes, spacing, limit = MAX_RESONATORS) {
    if (!Array.isArray(strokes) || !Number.isFinite(spacing) || spacing <= 0 || !Number.isInteger(limit) || limit < 0 || limit > MAX_RESONATORS) throw new Error('Enter a positive source spacing.');
    const points = [];
    for (const stroke of strokes) {
        if (!Array.isArray(stroke) || !stroke.length || stroke.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) throw new Error('Draw a valid source path.');
        if (points.length === limit) return { points, overflow: true };
        points.push({ ...stroke[0] });
        let remaining = spacing;
        for (let i = 1; i < stroke.length; i++) {
            const a = stroke[i - 1], b = stroke[i], length = Math.hypot(b.x - a.x, b.y - a.y);
            if (!length) continue;
            while (remaining <= length) {
                if (points.length === limit) return { points, overflow: true };
                const t = remaining / length;
                points.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
                remaining += spacing;
            }
            remaining -= length;
        }
    }
    return { points, overflow: false };
}
// Generate a batch first, then validate the complete list: additions are atomic.
export function add_sources(existing, mode, pattern, source, options = {}) {
    if (!['single','circle','line','freehand'].includes(pattern)) throw new Error('Choose a source arrangement.');
    const drawn = pattern === 'freehand' ? freehand_points(options.strokes, options.spacing, Math.max(0, MAX_RESONATORS - existing.length)) : null;
    if (drawn?.overflow) throw new Error(`Drawing exceeds the ${MAX_RESONATORS - existing.length} available source${MAX_RESONATORS - existing.length===1?'':'s'}. Increase Source spacing or undo a stroke.`);
    if (drawn && !drawn.points.length) throw new Error('Draw or click to place wave sources first.');
    const count = drawn ? drawn.points.length : pattern === 'single' ? 1 : options.count;
    if (!Number.isInteger(count) || count < 1 || existing.length + count > MAX_RESONATORS) throw new Error(`Use at most ${MAX_RESONATORS} wave sources in total.`);
    const validate = mode === 'particles' ? validate_source : validate_resonator;
    const batch = Array.from({ length: count }, (_, i) => {
        let x = source.x, y = source.y;
        if (drawn) {
            ({ x, y } = drawn.points[i]);
        } else if (pattern === 'circle') {
            if (!Number.isFinite(options.radius) || options.radius < 0 || options.radius > 10000 || !Number.isFinite(options.rotation)) throw new Error('Enter a radius from 0 to 10000 and a finite rotation.');
            const angle = TAU * i / count + options.rotation * Math.PI / 180;
            if (count > 1) { x += options.radius * Math.cos(angle); y += options.radius * Math.sin(angle); }
        } else if (pattern === 'line') {
            const t = count === 1 ? 0 : i / (count - 1);
            x = options.startX + t * (options.endX - options.startX);
            y = options.startY + t * (options.endY - options.startY);
        }
        return validate({ ...source, x, y });
    });
    return [...existing, ...batch];
}
