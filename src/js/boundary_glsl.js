// Shared pixel-width border and coverage for both renderers. Positive distance is inside.
export const BOUNDARY_COLOR = `
vec4 boundary_color(vec3 fill, vec3 background, vec3 border, float distance, float pixelSize, float borderWidth, bool transparent) {
    float aa = pixelSize * .75;
    // Keep coverage inside the outline so cropped pixel margins remain exact.
    float coverage = smoothstep(0., 2. * aa, distance);
    float inset = borderWidth * pixelSize;
    vec3 color = borderWidth > 0. ? mix(border, fill, smoothstep(max(0., inset - aa), inset + aa, distance)) : fill;
    return transparent ? vec4(color, coverage) : vec4(mix(background, color, coverage), 1.);
}`;
