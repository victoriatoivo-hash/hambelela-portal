(() => {
    'use strict';
    const script = document.currentScript;
    const book = new URL(script.dataset.book, location.href);
    if (location.pathname === book.pathname) return;
    const key = 'delivery-cashbook-next-' + script.dataset.employee;
    let busy = false, next = 0;
    function snooze() {
        next = Date.now() + 15 * 60000;
        try { localStorage.setItem(key, String(next)); } catch {}
    }
    function occupied() {
        const modalOpen = [...document.querySelectorAll('dialog[open], [aria-modal="true"]')]
            .some(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
        return document.hidden || modalOpen
            || document.activeElement?.matches('input, textarea, select, [contenteditable=true]');
    }
    async function check() {
        try { next = Math.max(next, Number(localStorage.getItem(key)) || 0); } catch {}
        if (busy || occupied() || Date.now() < next) return;
        busy = true;
        try {
            const result = await fetch(book.href + '?reminder=1', {cache:'no-store'});
            if (!result.ok) return;
            const {pending} = await result.json();
            if (!pending || occupied()) return;
            const gate = window.PortalNoticeGate;
            if (gate && !gate.acquire('delivery-cashbook')) return;
            if (!document.getElementById('delivery-cashbook-reminder-theme')) {
                const theme = document.createElement('link');
                theme.id = 'delivery-cashbook-reminder-theme';
                theme.rel = 'stylesheet';
                theme.href = new URL('../css/delivery-cashbook-reminder.css', script.src).href;
                document.head.append(theme);
            }
            const dialog = document.createElement('dialog');
            dialog.className = 'delivery-cashbook-reminder';
            try {
                const heading = document.createElement('h2'), note = document.createElement('p');
                const open = document.createElement('a'), later = document.createElement('button');
                heading.id = 'cashbook-reminder-heading';
                heading.textContent = 'Confirm delivery cash';
                dialog.setAttribute('aria-labelledby', heading.id);
                note.textContent = pending + (pending === 1 ? ' delivery fee is' : ' delivery fees are') + ' awaiting confirmation. Confirm the receipt date when the cash reaches the delivery fund.';
                open.href = book.href + '#pending'; open.textContent = 'Review pending fees'; open.className = 'button primary';
                later.type = 'button'; later.textContent = 'Remind me later'; later.className = 'button';
                later.onclick = () => dialog.close();
                dialog.onclose = () => { snooze(); dialog.remove(); gate?.release('delivery-cashbook'); };
                open.onclick = () => dialog.close();
                dialog.append(heading, note, open, document.createTextNode(' '), later);
                document.body.append(dialog); dialog.showModal(); snooze();
            } catch (error) { dialog.remove(); gate?.release('delivery-cashbook'); throw error; }
        } catch { /* The next check retries. */ }
        finally { busy = false; }
    }
    setTimeout(check, 2500);
    setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
})();
