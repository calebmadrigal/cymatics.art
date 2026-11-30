import { default_config as continuous_defaults, validate_config as validate_continuous } from './cymatics.js';
import { default_config as particle_defaults, validate_config as validate_particles } from './cellular.js';
export const MODES = ['continuous', 'particles'];
export function validate_mode(mode, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid mode settings.');
    if (!MODES.includes(mode)) throw new Error('Unknown simulation mode.');
    return mode === 'particles' ? validate_particles({ ...input, app: 'Cymatics.art/Particles', version: 1 }) : validate_continuous({ ...input, app: 'Cymatics.art', version: 1 });
}
export function default_document() {
    return { app: 'Cymatics.art', version: 2, mode: 'continuous', continuous: continuous_defaults(), particles: particle_defaults() };
}
export function read_document(input) {
    const doc = default_document();
    if (input === null || input === undefined) return doc;
    if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid Cymatics.art document.');
    if (input.app === 'Cymatics.art' && input.version === 2) {
        if (!MODES.includes(input.mode) || !input.continuous || !input.particles) throw new Error('Incomplete Cymatics.art document.');
        doc.mode = input.mode;
        for (const mode of MODES) doc[mode] = validate_mode(mode, input[mode]);
    } else if (input.version === 1 && ['Cymatics.art', 'Cymatics.art/Particles'].includes(input.app)) {
        doc.mode = input.app.endsWith('/Particles') ? 'particles' : 'continuous';
        doc[doc.mode] = validate_mode(doc.mode, input);
    } else throw new Error('This is not a supported Cymatics.art configuration.');
    return doc;
}
export function serialize_document(mode, configs) {
    const doc = { app: 'Cymatics.art', version: 2, mode };
    for (const key of MODES) {
        const cfg = { ...configs[key] };
        // Lists are authoritative. The former Basic controls are only read for old files.
        for (const obsolete of ['app','version','advanced','numResonators','distance','amplitude','frequency','phase_multiplier','waveform']) delete cfg[obsolete];
        doc[key] = cfg;
    }
    return doc;
}
