// A zip read in the browser: the WFF importer's .aab bundles and the inspector's frame sets.

const inflate = async (b: Uint8Array) =>
  new Uint8Array(
    await new Response(
      new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")),
    ).arrayBuffer(),
  );

// ponytail: central directory only, no zip64 and no encryption — a bundle is a few MB and every
// entry is stored or deflated. If a >4 GB one ever turns up, read the zip64 end-of-directory
// record instead of the 32-bit fields here.
export async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const d = new Uint8Array(buf);
  const v = new DataView(buf);
  let eocd = d.length - 22;

  while (eocd >= 0 && v.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip archive");
  const out = new Map<string, Uint8Array>();
  let off = v.getUint32(eocd + 16, true);

  for (let i = v.getUint16(eocd + 10, true); i > 0; i--) {
    if (off + 46 > d.length || v.getUint32(off, true) !== 0x02014b50) break;
    const method = v.getUint16(off + 10, true);
    const csize = v.getUint32(off + 20, true);
    const nameLen = v.getUint16(off + 28, true);
    const lho = v.getUint32(off + 42, true);
    const name = new TextDecoder().decode(d.subarray(off + 46, off + 46 + nameLen));
    // the local header repeats the name and carries an extra field of its own length, so where
    // the payload actually starts can only be read there
    const at = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
    const raw = d.subarray(at, at + csize);

    out.set(name, method ? await inflate(raw) : raw);
    off += 46 + nameLen + v.getUint16(off + 30, true) + v.getUint16(off + 32, true);
  }
  return out;
}
