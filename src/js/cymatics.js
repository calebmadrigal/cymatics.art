// Digital Cymatics: radial waves and specular image-source reflections.
// Coordinates are in graph units; frequency is cycles/unit and phase is radians.
export const TAU = 2 * Math.PI;
export const MAX_RESONATORS = 32;
export const MAX_SIDES = 128;
export const MAX_POLYGON_REFLECTIONS = 8;
export const MAX_SPLIT_REFLECTIONS = 256;
export const MAX_TOTAL_PATHS = 8192;
export const WAVEFORMS = ['sinc', 'sine', 'square', 'sawtooth', 'triangle'];
export const BOUNDARIES = ['None', 'Circle', 'Binary Split', 'Triangle', 'Square', 'Rectangle', 'Pentagon', 'Hexagon', 'Septagon', 'Octagon', '9-sides', '10-sides', '11-sides', '12-sides', 'Custom'];

export function uniformly_distributed_points(numPoints, distance, rotateRadians = 0) {
    if (numPoints === 1) return [{ x: 0, y: 0 }];
    return Array.from({ length: numPoints }, (_, i) => {
        const angle = TAU * i / numPoints + rotateRadians;
        return { x: distance * Math.cos(angle), y: distance * Math.sin(angle) };
    });
}

export function generate_resonators(cfg) {
    return uniformly_distributed_points(cfg.numResonators, cfg.distance).map(pt => ({
        ...pt, amplitude: cfg.amplitude, frequency: cfg.frequency,
        phase_multiplier: cfg.phase_multiplier, phase_offset: 0, waveform: cfg.waveform
    }));
}

export function default_config() {
    const cfg = {
        app: 'Cymatics.art', version: 1, advanced: false,
        numResonators: 2, distance: 1.5, amplitude: 1, frequency: 2,
        phase_multiplier: -1, waveform: 'sinc', combineOperator: '+',
        resonatorRotationDegrees: 0, boundaryRotationDegrees: 0,
        boundary: 'Binary Split', radius: 8, sides: 7, boundaryWidth: 8, boundaryHeight: 6, maxReflections: 2,
        phaseMode: 'animated', phase: 0, steps: 30, speed: 30,
        fuzzyLevel: 22, minOverride: 0, maxOverride: 1, rotationDegrees: 0,
        backgroundColor: '#0e1116',
        colorMap: 'gnuplot2', reverseColor: true, invertColor: false,
        colorStart: 0, colorCycles: 1, hueShiftDegrees: 0, saturationPercent: 0, luminosityPercent: 0,
        xCenter: 0, yCenter: 0, yHeight: 7.5
    };
    cfg.waves_list = generate_resonators(cfg);
    return cfg;
}

// Overrides stay at the user's selected values until explicitly changed.
export function config_with_patch(cfg, patch) {
    const next = { ...cfg, ...patch };
    if (Object.hasOwn(patch, 'boundary') && !Object.hasOwn(patch, 'maxReflections')) next.maxReflections = Math.min(next.maxReflections ?? 2, reflection_limit(next));
    return next;
}

function number(value, name, min = -1e6, max = 1e6, integer = false) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
        throw new Error(`${name} must be ${integer ? 'an integer' : 'a finite number'} between ${min} and ${max}.`);
    }
    return value;
}

export function validate_resonator(r) {
    if (!r || typeof r !== 'object') throw new Error('Invalid resonator.');
    if (!WAVEFORMS.includes(r.waveform)) throw new Error('Unknown resonator waveform.');
    return {
        x: number(r.x, 'X'), y: number(r.y, 'Y'),
        amplitude: number(r.amplitude, 'Amplitude', -10000, 10000),
        frequency: number(r.frequency, 'Frequency', 0, 10000),
        phase_multiplier: number(r.phase_multiplier, 'Phase multiplier', -1000, 1000),
        phase_offset: number(r.phase_offset, 'Phase offset', 0, TAU), waveform: r.waveform
    };
}

// Whitelist fields before applying imported or URL-provided configuration.
export function validate_config(input) {
    if (!input || input.app !== 'Cymatics.art' || input.version !== 1) throw new Error('This is not a supported Cymatics.art configuration.');
    const cfg = default_config();
    // Configurations from before rotation controls retain their original orientation.
    cfg.resonatorRotationDegrees = 0; cfg.boundaryRotationDegrees = 0;
    for (const key of Object.keys(cfg)) {
        if (Object.hasOwn(input, key)) cfg[key] = input[key];
    }
    // Older shared links, PNGs, JSON, and offline apps used resonators_list.
    if (!Object.hasOwn(input, 'waves_list') && Object.hasOwn(input, 'resonators_list')) cfg.waves_list = input.resonators_list;
    if (!Object.hasOwn(input, 'maxReflections')) cfg.maxReflections = cfg.boundary === 'Circle' || (cfg.boundary === 'Custom' && cfg.sides > 12) ? 1 : 2;
    for (const key of ['advanced', 'reverseColor', 'invertColor']) {
        if (typeof cfg[key] !== 'boolean') throw new Error(`Invalid ${key}.`);
    }
    if (!BOUNDARIES.includes(cfg.boundary) || !WAVEFORMS.includes(cfg.waveform) || !['+', '-', '*', '/'].includes(cfg.combineOperator)) throw new Error('Unknown boundary, waveform, or operator.');
    if (!['fixed', 'animated'].includes(cfg.phaseMode)) throw new Error('Invalid phase mode.');
    number(cfg.numResonators, 'Number of resonators', 1, MAX_RESONATORS, true);
    number(cfg.distance, 'Distance', 0, 10000);
    number(cfg.amplitude, 'Amplitude', -10000, 10000);
    number(cfg.frequency, 'Frequency', 0, 10000);
    number(cfg.phase_multiplier, 'Phase multiplier', -1000, 1000);
    number(cfg.radius, 'Radius', 0.001, 10000);
    number(cfg.boundaryWidth, 'Rectangle width', 0.001, 10000);
    number(cfg.boundaryHeight, 'Rectangle height', 0.001, 10000);
    number(cfg.sides, 'Sides', 3, MAX_SIDES, true);
    number(cfg.maxReflections, 'Maximum reflections', 0, reflection_limit(cfg), true);
    number(cfg.phase, 'Phase', 0, TAU);
    number(cfg.steps, 'Steps', 1, 10000, true);
    number(cfg.speed, 'Speed', 0.1, 120);
    number(cfg.fuzzyLevel, 'Fuzzy level', 0, 100);
    number(cfg.rotationDegrees, 'Rotation', -36000, 36000);
    number(cfg.resonatorRotationDegrees, 'Resonator rotation', -36000, 36000);
    number(cfg.boundaryRotationDegrees, 'Boundary rotation', -36000, 36000);
    if (typeof cfg.backgroundColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cfg.backgroundColor)) throw new Error('Background Color must be a six-digit hex color.');
    number(cfg.colorStart, 'Color start', 0, 255);
    number(cfg.colorCycles, 'Color cycles', 0.01, 100);
    number(cfg.hueShiftDegrees, 'Hue shift', -360, 360);
    number(cfg.saturationPercent, 'Saturation', -100, 100);
    number(cfg.luminosityPercent, 'Luminosity', -100, 100);
    number(cfg.xCenter, 'Center X'); number(cfg.yCenter, 'Center Y');
    number(cfg.yHeight, 'View height', 0.0001, 100000);
    for (const key of ['minOverride', 'maxOverride']) {
        if (cfg[key] !== null) number(cfg[key], key, 0, 1e20);
    }
    if (cfg.minOverride !== null && cfg.maxOverride !== null && cfg.minOverride >= cfg.maxOverride) throw new Error('Min Override must be less than Max Override.');
    if (typeof cfg.colorMap !== 'string') throw new Error('Invalid color map.');
    if (!Array.isArray(cfg.waves_list) || cfg.waves_list.length < 1 || cfg.waves_list.length > MAX_RESONATORS) throw new Error(`Use 1–${MAX_RESONATORS} resonators.`);
    cfg.waves_list = cfg.waves_list.map(validate_resonator);
    // The list is authoritative, including in Basic mode, until a Basic control changes.
    return cfg;
}

// Rotate around the origin without changing the source JSON coordinates.
export function rotate_point(point, degrees) {
    const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    return { x: point.x * c - point.y * s, y: point.x * s + point.y * c };
}

export function rotated_resonators(cfg) {
    return cfg.waves_list.map(r => ({ ...r, ...rotate_point(r, cfg.resonatorRotationDegrees ?? 0) }));
}

export function boundary_geometry(cfg) {
    if (cfg.boundary === 'None') return { kind: 0, vertices: [], edges: [] };
    if (cfg.boundary === 'Binary Split') {
        // Rotate both the wall segments and the clipping normal.
        return { kind: 2, vertices: [], normal: rotate_point({ x: 1, y: 0 }, cfg.boundaryRotationDegrees ?? 0), edges: [
            [{ x: -cfg.radius, y: -cfg.radius }, { x: -cfg.radius, y: cfg.radius }],
            [{ x: cfg.radius, y: cfg.radius }, { x: cfg.radius, y: -cfg.radius }]
        ].map(edge => edge.map(p => rotate_point(p, cfg.boundaryRotationDegrees ?? 0))) };
    }
    if (cfg.boundary === 'Rectangle') {
        const w = cfg.boundaryWidth / 2, h = cfg.boundaryHeight / 2;
        const vertices = [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }].map(p => rotate_point(p, cfg.boundaryRotationDegrees));
        return { kind: 1, vertices, edges: vertices.map((p, i) => [p, vertices[(i + 1) % 4]]) };
    }
    const namedSides = { Triangle: 3, Square: 4, Pentagon: 5, Hexagon: 6, Septagon: 7, Octagon: 8, '9-sides': 9, '10-sides': 10, '11-sides': 11, '12-sides': 12 };
    const n = cfg.boundary === 'Circle' ? 64 : cfg.boundary === 'Custom' ? cfg.sides : namedSides[cfg.boundary];
    const angle = (n === 4 ? Math.PI / 4 : Math.PI / 2) + (cfg.boundaryRotationDegrees ?? 0) * Math.PI / 180;
    const vertices = Array.from({ length: n }, (_, i) => ({ x: cfg.radius * Math.cos(TAU * i / n + angle), y: cfg.radius * Math.sin(TAU * i / n + angle) }));
    return { kind: 1, vertices, edges: vertices.map((v, i) => [v, vertices[(i + 1) % n]]) };
}

export function reflect_point(point, edge) {
    const [a, b] = edge;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy);
    return { x: 2 * (a.x + t * dx) - point.x, y: 2 * (a.y + t * dy) - point.y };
}

export function inside_boundary(p, geometry, radius) {
    if (geometry.kind === 0) return true;
    if (geometry.kind === 2) return Math.abs(p.x * geometry.normal.x + p.y * geometry.normal.y) <= radius;
    return geometry.edges.every(([a, b]) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-7);
}

export function reflection_limit(cfg) {
    return cfg.boundary === 'Binary Split' ? MAX_SPLIT_REFLECTIONS : MAX_POLYGON_REFLECTIONS;
}

export function reflection_plan(cfg, geometry = boundary_geometry(cfg)) {
    const requestedDepth = cfg.maxReflections ?? (geometry.edges.length > 12 ? 1 : 2);
    number(requestedDepth, 'Maximum reflections', 0, reflection_limit(cfg), true);
    const resonators = cfg.waves_list.length, walls = geometry.edges.length;
    let effectiveDepth = 0, pathCount = resonators, nextOrder = resonators * walls;
    for (let depth = 1; walls && depth <= requestedDepth; depth++) {
        if (pathCount + nextOrder > MAX_TOTAL_PATHS) break;
        pathCount += nextOrder; effectiveDepth = depth;
        nextOrder *= walls - 1;
    }
    return { requestedDepth, effectiveDepth, pathCount, pathBudget: MAX_TOTAL_PATHS, limited: walls > 0 && effectiveDepth < requestedDepth };
}

export function build_sources(cfg) {
    const geometry = boundary_geometry(cfg), plan = reflection_plan(cfg, geometry);
    const sources = [], infinite = geometry.kind === 2;
    function append_reflections(resonator, parent, previousWall) {
        if (parent.order >= plan.effectiveDepth) return;
        for (const [wall, edge] of geometry.edges.entries()) {
            if (wall === previousWall) continue;
            const image = reflect_point(parent, edge);
            // Unfold every earlier wall into the newest image's coordinate system.
            // Parallel walls are equally spaced: their first/last crossings imply all middle crossings.
            const previous = infinite && parent.pathEdges.length > 1 ? [parent.pathEdges.at(-1)] : parent.pathEdges;
            const pathEdges = [edge, ...previous.map(prior => prior.map(p => reflect_point(p, edge)))];
            const source = { ...resonator, ...image, order: parent.order + 1, pathEdges, edge, previousEdge: pathEdges[1], infinite };
            sources.push(source);
            append_reflections(resonator, source, wall);
        }
    }
    for (const resonator of rotated_resonators(cfg)) {
        const direct = { ...resonator, order: 0, pathEdges: [] };
        sources.push(direct); append_reflections(resonator, direct, -1);
    }
    return { sources, geometry, ...plan };
}

const cross = (ax, ay, bx, by) => ax * by - ay * bx;
export function intersection_parameter(p, source, edge, infinite = false) {
    const [a, b] = edge;
    const dx = source.x - p.x, dy = source.y - p.y;
    const ex = b.x - a.x, ey = b.y - a.y;
    const denominator = cross(dx, dy, ex, ey);
    if (Math.abs(denominator) < 1e-8) return -1;
    const t = cross(a.x - p.x, a.y - p.y, ex, ey) / denominator;
    const u = cross(a.x - p.x, a.y - p.y, dx, dy) / denominator;
    return t >= 0 && t < 1 && (infinite || (u >= -1e-7 && u < 1 - 1e-7)) ? t : -1;
}

export function visible_source(p, s) {
    if (!s.order) return true;
    const edges = s.pathEdges || (s.order === 1 ? [s.edge] : [s.edge, s.previousEdge]);
    let previous = -1;
    for (const edge of edges) {
        const t = intersection_parameter(p, s, edge, s.infinite);
        if (t < 0 || t <= previous + 1e-7) return false;
        previous = t;
    }
    return true;
}

export function wave_value(distance, s, phase) {
    const radial = TAU * s.frequency * distance;
    const angle = radial + phase * s.phase_multiplier + s.phase_offset;
    let wave;
    if (s.waveform === 'sinc') {
        // Match FuzzyGraph's phased radial sinc, with a bounded source core.
        wave = Math.sin(angle) / Math.max(radial, 1e-6);
        if (radial < 1e-6 && Math.abs(Math.sin(phase * s.phase_multiplier + s.phase_offset)) < 1e-6) wave = Math.cos(angle);
    } else if (s.waveform === 'sine') wave = Math.sin(angle);
    else if (s.waveform === 'square') wave = Math.sin(angle) >= 0 ? 1 : -1;
    else if (s.waveform === 'sawtooth') wave = 2 * ((angle / TAU + 0.5) % 1 + 1) % 2 - 1;
    else wave = 2 / Math.PI * Math.asin(Math.sin(angle));
    return s.amplitude * wave;
}

export function combine_values(a, b, operator) {
    if (operator === '+') return a + b;
    if (operator === '-') return a - b;
    if (operator === '*') return Math.max(-1e20, Math.min(1e20, a * b));
    return Math.max(-1e20, Math.min(1e20, a / (Math.abs(b) < 1e-6 ? (b < 0 ? -1e-6 : 1e-6) : b)));
}

export function evaluate_field(p, scene, cfg) {
    if (!inside_boundary(p, scene.geometry, cfg.radius)) return null;
    let value = 0, first = true;
    for (const source of scene.sources) {
        if (!visible_source(p, source)) continue;
        const wave = wave_value(Math.hypot(p.x - source.x, p.y - source.y), source, cfg.phase);
        value = first ? wave : combine_values(value, wave, cfg.combineOperator);
        first = false;
    }
    return value;
}

export function phase_at_step(step, steps) {
    return ((step % steps + steps) % steps) * TAU / steps;
}

export function screen_to_world(x, y, width, height, cfg) {
    const px = (x - width / 2) * cfg.yHeight / height;
    const py = (height / 2 - y) * cfg.yHeight / height;
    const angle = cfg.rotationDegrees * Math.PI / 180;
    return { x: cfg.xCenter + px * Math.cos(angle) - py * Math.sin(angle), y: cfg.yCenter + px * Math.sin(angle) + py * Math.cos(angle) };
}

export function sample_range(scene, cfg, width, height) {
    let min = Infinity, max = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 32; x++) {
        const p = screen_to_world((x + 0.5) * width / 32, (y + 0.5) * height / 24, width, height, cfg);
        const value = evaluate_field(p, scene, cfg);
        if (value === null || !Number.isFinite(value)) continue;
        const magnitude = Math.abs(value);
        min = Math.min(min, magnitude); max = Math.max(max, magnitude);
    }
    if (!Number.isFinite(min)) min = 0;
    return { min, max: Math.max(max, min + 1e-6) };
}

// Bounds in camera-oriented graph coordinates. Infinite boundaries have no crop.
export function boundary_view_bounds(cfg, geometry = boundary_geometry(cfg)) {
    if (geometry.kind !== 1) return null;
    const vertices = geometry.vertices.map(p => rotate_point(p, -cfg.rotationDegrees));
    const minX = Math.min(...vertices.map(p => p.x)), maxX = Math.max(...vertices.map(p => p.x));
    const minY = Math.min(...vertices.map(p => p.y)), maxY = Math.max(...vertices.map(p => p.y));
    return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}

export function boundary_fully_visible(cfg, width, height, bounds = boundary_view_bounds(cfg)) {
    if (!bounds || width <= 0 || height <= 0) return false;
    const center = rotate_point({ x: cfg.xCenter, y: cfg.yCenter }, -cfg.rotationDegrees);
    const halfHeight = cfg.yHeight / 2, halfWidth = halfHeight * width / height;
    const epsilon = 1e-8;
    return bounds.minX >= center.x - halfWidth - epsilon && bounds.maxX <= center.x + halfWidth + epsilon &&
        bounds.minY >= center.y - halfHeight - epsilon && bounds.maxY <= center.y + halfHeight + epsilon;
}

export function crop_view_config(cfg, bounds, width, height, margin = 0) {
    number(margin, 'Crop margin', 0, 2047, true);
    const innerWidth = width - 2 * margin, innerHeight = height - 2 * margin;
    if (innerWidth <= 0 || innerHeight <= 0) throw new Error('Margin must leave room for the boundary inside the output width and height.');
    const center = rotate_point({ x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }, cfg.rotationDegrees);
    // Fit within the inner rectangle; the remaining output pixels are background margin.
    return { ...cfg, xCenter: center.x, yCenter: center.y, yHeight: height * Math.max(bounds.height / innerHeight, bounds.width / innerWidth) };
}

export function linked_dimensions(value, aspect, changed = 'width', margin = 0) {
    number(margin, 'Crop margin', 0, 2047, true);
    const padding = 2 * margin, inner = value - padding;
    if (inner <= 0) throw new Error('Margin must leave room for the boundary inside the output width and height.');
    const width = changed === 'width' ? inner : inner * aspect;
    const height = changed === 'height' ? inner : inner / aspect;
    const capacity = 12000000 - padding * padding;
    if ((padding + 2) ** 2 > 12000000) throw new Error('This margin is too large for the 12 megapixel export limit.');
    // Scale the boundary to fit export limits while keeping the pixel margin fixed.
    const areaFactor = 2 * capacity / (padding * (width + height) + Math.sqrt(padding * padding * (width + height) ** 2 + 4 * width * height * capacity));
    const factor = Math.min(1, (4096 - padding) / width, (4096 - padding) / height, areaFactor);
    const size = { width: Math.max(padding + 1, Math.round(width * factor + padding)), height: Math.max(padding + 1, Math.round(height * factor + padding)) };
    while (size.width * size.height > 12000000) {
        if (size.width >= size.height) size.width--; else size.height--;
    }
    return size;
}
