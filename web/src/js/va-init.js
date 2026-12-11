// Vercel Web Analytics: queue a beforeSend that drops the query and hash (hospital deep links) before anything is sent.
window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
window.va('beforeSend', (e) => ({ ...e, url: e.url.split(/[?#]/)[0] }));
