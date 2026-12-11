// A zip built in the test, entries deflated or stored, for the readers of core/import/zip.ts.
const deflate = async (b: Uint8Array) =>
  new Uint8Array(
    await new Response(
      new Blob([b as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw")),
    ).arrayBuffer(),
  );

/** A zip with one deflated entry and one stored one, so the reader's both paths are exercised. */
export async function bundle(entries: [string, Uint8Array, boolean][]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let off = 0;

  for (const [name, data, packed] of entries) {
    const body = packed ? await deflate(data) : data;
    const n = enc.encode(name);
    const local = new Uint8Array(30 + n.length);
    const lv = new DataView(local.buffer);

    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, packed ? 8 : 0, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);

    const cd = new Uint8Array(46 + n.length);
    const cv = new DataView(cd.buffer);

    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, packed ? 8 : 0, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, n.length, true);
    cv.setUint32(42, off, true);
    cd.set(n, 46);

    chunks.push(local, body);
    dir.push(cd);
    off += local.length + body.length;
  }
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  const dirSize = dir.reduce((a, c) => a + c.length, 0);

  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, dirSize, true);
  ev.setUint32(16, off, true);

  const all = [...chunks, ...dir, eocd];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let at = 0;

  for (const c of all) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
