// This code runs in a dedicated worker, with the same scanner as the CLI.
// file.slice keeps the read bounded even when a single record is enormous.
async function scanLocal(file, progress, cancelled) {
  const s = createScanner();
  if (!file) {
    s.push(demoBytes());
  } else {
    const step = 512 * 1024;
    let lastUpdate = 0;
    for (let i = 0; i < file.size; i += step) {
      if (cancelled()) return;
      const bytes = new Uint8Array(await file.slice(i, i + step).arrayBuffer());
      if (bytes.length !== Math.min(step, file.size - i)) throw new Error('Short read');
      s.push(bytes);
      if (performance.now() - lastUpdate > 80) {
        progress((i + bytes.length) / file.size);
        lastUpdate = performance.now();
      }
    }
  }
  return s.finish();
}

if (typeof document === 'undefined') {
  self.onmessage = async ({data}) => {
    try {
      const result = await scanLocal(data, progress => self.postMessage({progress}), () => false);
      self.postMessage({result});
    } catch {
      self.postMessage({error: true});
    }
  };
}
