export const BLOCK_ENHANCEMENT_SOURCE = String.raw`export function createEnhancementController(options) {
  const mounted = new Map();
  const modules = new Map();
  const notify = (root) => {
    root.dataset.enhancement = 'failed';
    const status = root.ownerDocument.createElement('p');
    status.className = 'psb-enhancement-status';
    status.setAttribute('role', 'status');
    status.textContent = options.errorMessage;
    root.append(status);
  };
  const restore = (entry) => {
    for (const attribute of [...entry.root.attributes]) entry.root.removeAttribute(attribute.name);
    for (const [name, value] of entry.attributes) entry.root.setAttribute(name, value);
    entry.root.replaceChildren(...entry.baseline.map(node => node.cloneNode(true)));
  };
  const cleanup = async (entry) => {
    entry.controller.abort();
    await entry.promise;
    if (entry.cleaned) return;
    entry.cleaned = true;
    try { if (entry.cleanup) await entry.cleanup(); }
    catch { restore(entry); notify(entry.root); }
  };
  return {
    mount(spec) {
      const existing = mounted.get(spec.root);
      if (existing) return existing.promise;
      const entry = { root: spec.root, controller: new AbortController(), attributes: [...spec.root.attributes].map(attribute => [attribute.name, attribute.value]), baseline: [...spec.root.childNodes].map(node => node.cloneNode(true)), cleanup: undefined, cleaned: false, promise: undefined };
      mounted.set(spec.root, entry);
      entry.promise = (async () => {
        if (spec.motion && options.reducedMotion) { spec.root.dataset.enhancement = 'static'; return; }
        try {
          let pending = modules.get(spec.module);
          if (!pending) { pending = Promise.resolve().then(() => options.load(spec.module)); modules.set(spec.module, pending); }
          const module = await pending;
          if (entry.controller.signal.aborted) return;
          if (typeof module.init !== 'function') throw new Error('Invalid enhancement');
          const result = await module.init({ root: spec.root, inputs: spec.inputs, params: spec.params, signal: entry.controller.signal, reducedMotion: options.reducedMotion });
          if (result !== undefined && typeof result !== 'function') throw new Error('Invalid cleanup');
          entry.cleanup = result;
          if (!entry.controller.signal.aborted) spec.root.dataset.enhancement = 'ready';
        } catch {
          entry.controller.abort();
          restore(entry);
          notify(spec.root);
        }
      })();
      return entry.promise;
    },
    async unmount(root) {
      const entry = mounted.get(root);
      if (!entry) return;
      await cleanup(entry);
      if (mounted.get(root) === entry) mounted.delete(root);
    },
    async dispose() {
      const entries = [...mounted.values()];
      await Promise.all(entries.map(async entry => { await cleanup(entry); if (mounted.get(entry.root) === entry) mounted.delete(entry.root); }));
    }
  };
}
`;
