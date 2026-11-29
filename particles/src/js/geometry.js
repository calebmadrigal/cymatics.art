export const TAU = 2 * Math.PI;

function number(value, name, min = -1e6, max = 1e6, integer = false) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
        throw new Error(`${name} must be ${integer ? 'an integer' : 'a finite number'} between ${min} and ${max}.`);
    }
    return value;
}

export function rotate_point(point, degrees) {
    const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    return { x: point.x * c - point.y * s, y: point.x * s + point.y * c };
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

export function inside_boundary(p, geometry, radius) {
    if (geometry.kind === 0) return true;
    if (geometry.kind === 2) return Math.abs(p.x * geometry.normal.x + p.y * geometry.normal.y) <= radius;
    return geometry.edges.every(([a, b]) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-7);
}

export function screen_to_world(x, y, width, height, cfg) {
    const px = (x - width / 2) * cfg.yHeight / height;
    const py = (height / 2 - y) * cfg.yHeight / height;
    const angle = cfg.rotationDegrees * Math.PI / 180;
    return { x: cfg.xCenter + px * Math.cos(angle) - py * Math.sin(angle), y: cfg.yCenter + px * Math.sin(angle) + py * Math.cos(angle) };
}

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
