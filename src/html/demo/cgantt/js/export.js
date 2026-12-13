/* Browser-only helpers: downloads, PNG rendering at print resolution, clipboard, printing. */
(function (CG) {
  'use strict';

  const DPI = 300;

  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = bytes => (bytes.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

  /* Insert a pHYs chunk after IHDR so Word places the picture at its true physical size. */
  function withDpi(png, dpi) {
    const chunk = new Uint8Array(21);
    const v = new DataView(chunk.buffer);
    const ppm = Math.round(dpi / 0.0254);
    v.setUint32(0, 9);
    chunk.set([112, 72, 89, 115], 4); // "pHYs"
    v.setUint32(8, ppm);
    v.setUint32(12, ppm);
    chunk[16] = 1;
    v.setUint32(17, crc32(chunk.subarray(4, 17)));
    const ihdrEnd = 33;
    const out = new Uint8Array(png.length + chunk.length);
    out.set(png.subarray(0, ihdrEnd));
    out.set(chunk, ihdrEnd);
    out.set(png.subarray(ihdrEnd), ihdrEnd + chunk.length);
    return out;
  }

  function renderPNG(chart) {
    return new Promise((resolve, reject) => {
      const w = Math.round(chart.widthMm / 25.4 * DPI);
      const h = Math.round(chart.heightMm / 25.4 * DPI);
      const sized = chart.svg.replace(/width="[^"]+" height="[^"]+"/, `width="${w}" height="${h}"`);
      const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
      const img = new Image();
      const fail = msg => { URL.revokeObjectURL(url); reject(new Error(msg)); };
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        canvas.toBlob(async blob => {
          if (!blob) return fail('The image is too large for this browser; export SVG instead.');
          resolve(new Blob([withDpi(new Uint8Array(await blob.arrayBuffer()), DPI)], { type: 'image/png' }));
        }, 'image/png');
      };
      img.onerror = () => fail('Could not render the chart to an image.');
      img.src = url;
    });
  }

  function copyPNG(chart) {
    if (!navigator.clipboard || !window.ClipboardItem) return Promise.reject(new Error('This browser cannot copy images; use the PNG download.'));
    /* Passing a promise keeps the user-gesture requirement satisfied in Safari. */
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': renderPNG(chart) })]);
  }

  async function copyRich(html, plain) {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' })
      })]);
      return;
    }
    const handler = e => {
      e.clipboardData.setData('text/html', html);
      e.clipboardData.setData('text/plain', plain);
      e.preventDefault();
    };
    document.addEventListener('copy', handler);
    const ok = document.execCommand('copy');
    document.removeEventListener('copy', handler);
    if (!ok) throw new Error('Copy was blocked by the browser.');
  }

  /* Fill the print-only area with the chart, sized to fit one page of the chosen format. */
  function preparePrint(chart, pageKey) {
    const page = CG.PAGES[pageKey];
    const scale = Math.min(1, (page.h - 2) / chart.heightMm);
    document.getElementById('page-style').textContent = `@page { size: ${page.css}; margin: 12mm; }`;
    const area = document.getElementById('print-area');
    area.innerHTML = chart.svg.replace(/width="[^"]+" height="[^"]+"/,
      `width="${(chart.widthMm * scale).toFixed(2)}mm" height="${(chart.heightMm * scale).toFixed(2)}mm"`);
  }

  Object.assign(CG, { download, renderPNG, copyPNG, copyRich, preparePrint });
})(globalThis.CG = globalThis.CG || {});
