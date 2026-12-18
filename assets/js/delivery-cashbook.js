(() => {
    const selector = '[data-cashbook-sheet]';
    let loading = false;
    const editing = () => document.querySelector(selector + ' details[open]') ||
        [...document.querySelectorAll(selector + ' input:not([type=hidden])')].some(input => input.value !== input.defaultValue);
    const paused = () => document.hidden || editing() || document.activeElement?.matches('input, textarea, select, button, summary, a');
    async function refresh() {
        if (paused() || loading) return;
        loading = true;
        try {
            const result = await fetch(location.href, {cache:'no-store'});
            if (!result.ok || result.redirected) return;
            const updated = new DOMParser().parseFromString(await result.text(), 'text/html').querySelector(selector);
            const current = document.querySelector(selector);
            if (current && updated && updated.dataset.revision !== current.dataset.revision && !paused()) current.replaceWith(updated);
        } catch { /* Retry next time the sheet is visible. */ }
        finally { loading = false; }
    }
    setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
})();
