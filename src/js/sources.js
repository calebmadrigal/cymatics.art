import { TAU, MAX_RESONATORS, validate_resonator } from './cymatics.js';
import { validate_source } from './cellular.js';
// Generate a batch first, then validate the complete list: additions are atomic.
export function add_sources(existing, mode, pattern, source, options = {}) {
    const count = pattern === 'single' ? 1 : options.count;
    if (!['single','circle','line'].includes(pattern)) throw new Error('Choose a source arrangement.');
    if (!Number.isInteger(count) || count < 1 || existing.length + count > MAX_RESONATORS) throw new Error(`Use at most ${MAX_RESONATORS} wave sources in total.`);
    const validate = mode === 'particles' ? validate_source : validate_resonator;
    const batch = Array.from({ length: count }, (_, i) => {
        let x = source.x, y = source.y;
        if (pattern === 'circle') {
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
