// Runtime URLs keep Parcel from bundling hosted-only PWA assets into the HTML.
// Downloads omit these links, so local copies remain completely self-contained.
export function enable_pwa() {
    if (process.env.NODE_ENV !== 'production') return;
    const links = document.querySelectorAll('link[data-pwa-href]');
    if (!links.length || !window.isSecureContext || !['http:', 'https:'].includes(location.protocol)) return;
    links.forEach(link => { link.href = link.dataset.pwaHref; });
    if (!('serviceWorker' in navigator)) return;
    const workerURL = new URL('./service-worker.js', document.baseURI).href;
    const register = () => navigator.serviceWorker.register(workerURL, { updateViaCache: 'none' })
        .catch(error => console.warn('Cymatics.art could not enable offline browsing:', error));
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
}
