import test from 'node:test';
import assert from 'node:assert/strict';
import { default_config, validate_config, config_with_patch, build_sources, reflection_plan, visible_source, wave_value, evaluate_field, generate_resonators, rotate_point, MAX_TOTAL_PATHS, MAX_SPLIT_REFLECTIONS } from '../src/js/cymatics.js';
import { source_texture_data } from '../src/js/cymatics_glsl.js';
const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
function config(patch = {}) { const cfg = { ...default_config(),numResonators:2,frequency:2,resonatorRotationDegrees:0,boundaryRotationDegrees:0,boundary:'Binary Split', ...patch }; cfg.waves_list = generate_resonators(cfg); return cfg; }

test('reflection depth defaults, limits, imports and boundary changes preserve explicit color overrides', () => {
    const cfg = default_config(); assert.equal(cfg.maxReflections, 2);
    for (const maxReflections of [0, 1, 8]) assert.equal(validate_config({ ...cfg, boundary: 'Triangle', maxReflections }).maxReflections, maxReflections);
    for (const maxReflections of [-1, .5, 9, NaN, Infinity, '3']) assert.throws(() => validate_config({ ...cfg, boundary: 'Hexagon', maxReflections }));
    assert.equal(validate_config({ ...cfg, boundary:'Binary Split', maxReflections: MAX_SPLIT_REFLECTIONS }).maxReflections, MAX_SPLIT_REFLECTIONS);
    assert.throws(() => validate_config({ ...cfg, maxReflections: MAX_SPLIT_REFLECTIONS + 1 }));
    const changed = config_with_patch({ ...cfg, maxReflections: 128, maxOverride: 8 }, { boundary: 'Triangle' });
    assert.equal(changed.maxReflections, 8); assert.equal(changed.maxOverride, 8); assert.equal(changed.minOverride, 0);
    for (const [boundary, sides, expected] of [['Square', 4, 2], ['Circle', 64, 1], ['Custom', 20, 1], ['Custom', 6, 2]]) {
        const legacy = { ...cfg, boundary, sides }; delete legacy.maxReflections;
        assert.equal(validate_config(legacy).maxReflections, expected);
    }
});

test('zero reflections retains direct waves and boundary clipping', () => {
    for (const boundary of ['Binary Split', 'Triangle', 'Circle', 'Ellipse', 'Rectangle', 'Custom', 'None']) {
        const cfg = config({ boundary, maxReflections: 0 }); const scene = build_sources(cfg);
        assert.equal(scene.sources.length, cfg.waves_list.length); assert.equal(scene.effectiveDepth, 0);
        assert.ok(scene.sources.every(s => s.order === 0));
        near(evaluate_field({ x: .2, y: .3 }, scene, cfg), cfg.waves_list.reduce((sum, r) => sum + wave_value(Math.hypot(r.x - .2, r.y - .3), r, cfg.phase), 0));
        if (boundary !== 'None') assert.equal(evaluate_field({ x: 1e6, y: 1e6 }, scene, cfg), null);
    }
});

test('path budget chooses complete levels equally for all resonators before generation', () => {
    for (const [boundary, numResonators, sides, maxReflections, depth, count] of [
        ['Triangle', 2, 7, 8, 8, 1532], ['Square', 2, 7, 8, 6, 2914],
        ['Hexagon', 2, 7, 8, 4, 1874], ['12-sides', 32, 7, 8, 2, 4640],
        ['Circle', 2, 7, 8, 1, 130], ['Circle', 1, 7, 8, 2, 4097],
        ['Custom', 32, 128, 8, 1, 4128], ['Binary Split', 32, 7, 256, 127, 8160]
    ]) {
        const cfg = config({ boundary, numResonators, sides, maxReflections });
        const scene = build_sources(cfg), plan = reflection_plan(cfg);
        assert.equal(scene.effectiveDepth, depth, boundary); assert.equal(scene.pathCount, count, boundary);
        assert.equal(scene.sources.length, count); assert.ok(count <= MAX_TOTAL_PATHS);
        assert.equal(scene.limited, depth < maxReflections); assert.equal(plan.pathCount, count);
        const directIndices = scene.sources.flatMap((s, i) => s.order === 0 ? [i] : []);
        assert.equal(directIndices.length, numResonators);
        for (let i = 0; i < directIndices.length; i++) {
            const group = scene.sources.slice(directIndices[i], directIndices[i + 1] ?? count);
            assert.equal(group.length, count / numResonators); assert.equal(Math.max(...group.map(s => s.order)), depth);
        }
    }
});

test('higher rectangle reflections match an independent analytic lattice of image sources', () => {
    const cfg = config({ boundary: 'Rectangle', boundaryWidth: 4, boundaryHeight: 2, numResonators: 1, maxReflections: 8, phase: .7 });
    cfg.waves_list = [{ x: .37, y: .21, amplitude: 1, frequency: .23, phase_multiplier: -1, phase_offset: .4, waveform: 'sine' }];
    const scene = build_sources(cfg), depth = scene.effectiveDepth;
    assert.equal(depth, 7);
    const images = [];
    for (let x = -depth; x <= depth; x++) for (let y = -depth; y <= depth; y++) {
        if (Math.abs(x) + Math.abs(y) <= depth) images.push({ ...cfg.waves_list[0], x: x * 4 + (Math.abs(x) % 2 ? -1 : 1) * .37, y: y * 2 + (Math.abs(y) % 2 ? -1 : 1) * .21 });
    }
    assert.equal(images.length, 1 + 2 * depth * (depth + 1));
    const key = s => `${s.x.toFixed(6)},${s.y.toFixed(6)}`;
    // Avoid rays through exact rectangle corners, where simultaneous wall bounces are undefined.
    for (const p of [{ x: .13, y: -.27 }, { x: -1.31, y: .53 }, { x: 1.117321, y: -.631989 }]) {
        const visible = scene.sources.filter(s => visible_source(p, s));
        assert.deepEqual(visible.map(key).sort(), images.map(key).sort());
        const expected = images.reduce((sum, s) => sum + wave_value(Math.hypot(p.x - s.x, p.y - s.y), s, cfg.phase), 0);
        near(evaluate_field(p, scene, cfg), expected, 1e-7);
    }
});

test('every unfolded finite wall must be crossed in order, including the third and later walls', () => {
    const edge = x => [{ x, y: -1 }, { x, y: 1 }];
    const source = { x: 10, y: 0, order: 4, pathEdges: [edge(1), edge(3), edge(5), edge(7)] };
    assert.equal(visible_source({ x: 0, y: 0 }, source), true);
    assert.equal(visible_source({ x: 0, y: 0 }, { ...source, pathEdges: [edge(1), edge(3), [{ x: 5, y: 1 }, { x: 5, y: 2 }], edge(7)] }), false);
    assert.equal(visible_source({ x: 0, y: 0 }, { ...source, pathEdges: [edge(1), edge(3), edge(7), edge(5)] }), false);
});

test('Binary Split supports 256 bounces with analytic image positions and constant-size wall records', () => {
    const cfg = config({ boundary: 'Binary Split', radius: 2, numResonators: 1, maxReflections: 256 });
    cfg.waves_list[0].x = .31; cfg.waves_list[0].y = .2;
    const scene = build_sources(cfg); assert.equal(scene.sources.length, 513); assert.equal(scene.effectiveDepth, 256);
    for (const depth of [1, 2, 3, 8, 64, 128, 256]) {
        const sources = scene.sources.filter(s => s.order === depth).sort((a, b) => a.x - b.x);
        assert.equal(sources.length, 2);
        const shift = depth % 2 ? -.31 : .31;
        near(sources[0].x, -4 * depth + shift); near(sources[1].x, 4 * depth + shift);
        for (const s of sources) { assert.ok(s.pathEdges.length <= 2); assert.equal(visible_source({ x: .13, y: .42 }, s), true); }
    }
});

test('deep reflection fields rotate with the source and boundary for polygons and Binary Split', () => {
    for (const boundary of ['Triangle', 'Hexagon', 'Binary Split']) {
        const cfg = config({ boundary, maxReflections: boundary === 'Binary Split' ? 64 : 3, phase: .7 });
        const p = { x: .31, y: .42 }, turned = { ...cfg, boundaryRotationDegrees: 37, resonatorRotationDegrees: 37 };
        near(evaluate_field(p, build_sources(cfg), cfg), evaluate_field(rotate_point(p, 37), build_sources(turned), turned), 1e-6);
    }
});

test('tiled GPU source records retain all paths beyond the first 256 rows', () => {
    for (const cfg of [config({ boundary: 'Triangle', maxReflections: 8 }), config({ boundary: 'Binary Split', numResonators: 1, maxReflections: 256 })]) {
        const scene = build_sources(cfg), data = source_texture_data(scene), stride = 10;
        assert.ok(scene.sources.length > 256); assert.ok(data.width <= 320); assert.ok(data.height <= 256);
        for (let i = 0; i < scene.sources.length; i++) {
            const offset = ((i % data.height) * data.width + Math.floor(i / data.height) * stride) * 4, s = scene.sources[i];
            near(data.records[offset], s.x, 1e-4); near(data.records[offset + 1], s.y, 1e-4);
            assert.equal(data.records[offset + 7], s.order);
            s.pathEdges.forEach(([a, b], j) => {
                const record = [...data.records.subarray(offset + 8 + j * 4, offset + 12 + j * 4)];
                [a.x, a.y, b.x, b.y].forEach((v, k) => near(record[k], v, 1e-4));
            });
        }
    }
    assert.throws(() => source_texture_data({ sources: Array(MAX_TOTAL_PATHS + 1) }), /budget/);
});
