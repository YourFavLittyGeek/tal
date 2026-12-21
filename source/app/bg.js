/* Background runs: big tools and pipelines run in a Web Worker, so the page stays usable and the run can be cancelled.
   The worker is built from this page's own scripts (nothing is downloaded). If a browser does not allow it, the run
   happens on the page as before. */
(function (root) {
  const IDS = ['engine', 'stats', 'core', 'refdata', 'harm', 'toolsa', 'toolsb'];
  const MAIN = `
    self.onmessage = function (e) {
      var m = e.data, RT = self.RT;
      try {
        RT.dateOrder = m.dateOrder; RT.dateAnswers = m.dateAnswers; var out;
        if (m.kind === 'tool') out = RT.runTool(RT.byId[m.tool], m.inputs, m.params, { ws: m.ws });
        else out = RT.runPipeline(m.ws, m.steps, m.upTo, function (i) { self.postMessage({ step: i + 1 }); });
        self.postMessage({ ok: true, out: out });
      } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err), dateAsk: err && err.dateAsk || null }); }
    };
    self.postMessage({ ready: true });`;
  let url = null, broken = false, cur = null;
  function make() {
    if (broken || typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    try {
      if (!url) {
        const src = IDS.map((id) => { const el = document.getElementById('tal-src-' + id); return el ? el.textContent : ''; });
        if (src.some((s) => !s)) { broken = true; return null; }
        url = URL.createObjectURL(new Blob([src.join('\n;'), '\n;', MAIN], { type: 'text/javascript' }));
      }
      return new Worker(url);
    } catch (e) { broken = true; return null; }
  }
  // resolves with the result; rejects with { fallback: true } when no worker can be used, or { cancelled: true }
  function run(job, onStep) {
    return new Promise((resolve, reject) => {
      const w = make(); if (!w) { reject({ fallback: true }); return; }
      let ready = false; const end = () => { clearTimeout(t); w.terminate(); cur = null; };
      const t = setTimeout(() => { if (!ready) { broken = true; end(); reject({ fallback: true }); } }, 6000);
      cur = { cancel: () => { end(); reject({ cancelled: true }); } };
      w.onmessage = (e) => {
        const m = e.data || {};
        if (m.ready) { ready = true; clearTimeout(t); try { w.postMessage({ ...job, dateOrder: root.RT.dateOrder, dateAnswers: root.RT.dateAnswers }); } catch (x) { end(); reject({ fallback: true }); } return; }
        if (m.step) { if (onStep) onStep(m.step); return; }
        end(); if (m.ok) resolve(m.out); else { const x = new Error(m.error); x.dateAsk = m.dateAsk; reject(x); }
      };
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); end(); if (!ready) { broken = true; reject({ fallback: true }); } else reject(new Error('This run needs more memory than the browser tab has. Try fewer rows or columns.')); };
    });
  }
  root.TalBg = { run, busy: () => !!cur, cancel: () => { if (cur) cur.cancel(); }, from: 20000 };
})(typeof window !== 'undefined' ? window : globalThis);
