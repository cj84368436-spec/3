// Accept a single baseline scan from the client encoder. Walk coefficients
// without IDCT, pixels, an image-sized allocation, or a general-purpose codec.
export function validJpeg(b, preview = false) {
  if (
    !(b instanceof Uint8Array) ||
    b.length > 8 * 1024 * 1024 ||
    b.length < 64 ||
    b[0] !== 255 ||
    b[1] !== 216
  )
    return false;
  let p = 2,
    components,
    width,
    height,
    mx = 1,
    my = 1;
  const tables = new Map(),
    quant = new Set();
  const word = (i) => b[i] * 256 + b[i + 1];
  for (let segments = 0; segments < 32 && p + 4 <= b.length; segments++) {
    if (b[p++] !== 255) return false;
    const marker = b[p++],
      len = word(p),
      end = p + len;
    if (len < 2 || end > b.length) return false;
    p += 2;
    if (marker === 224) {
      // Only plain JFIF, no thumbnails. Reject EXIF/GPS, XMP, ICC and comments anywhere.
      if (
        len !== 16 ||
        word(p) !== 0x4a46 ||
        word(p + 2) !== 0x4946 ||
        b[p + 4] ||
        word(end - 2)
      )
        return false;
      p = end;
    } else if (marker === 219) {
      while (p < end) {
        const id = b[p++];
        if (id > 3 || quant.has(id) || p + 64 > end) return false;
        quant.add(id);
        for (let k = 0; k < 64; k++) if (!b[p++]) return false;
      }
    } else if (marker === 196) {
      while (p < end) {
        const id = b[p++];
        if (id & ~0x13 || tables.has(id) || p + 16 > end) return false;
        const sizes = p,
          tree = [];
        p += 16;
        let code = 0,
          total = 0;
        for (let n = 0; n < 16; n++) {
          const count = b[sizes + n];
          total += count;
          if (total > 256 || code + count >= 2 ** (n + 1) || p + count > end)
            return false;
          tree.push([code, code + count, p - code]);
          for (let k = 0; k < count; k++) {
            const symbol = b[p++];
            if (
              id < 16
                ? symbol > 11
                : (symbol & 15) > 10 ||
                  (!(symbol & 15) && symbol !== 0 && symbol !== 240)
            )
              return false;
          }
          code = (code + count) * 2;
        }
        if (!total) return false;
        tables.set(id, tree);
      }
    } else if (marker === 192) {
      if (components || b[p++] !== 8) return false;
      height = word(p);
      width = word(p + 2);
      p += 4;
      if (
        !height ||
        !width ||
        height > 1536 ||
        width > 1536 ||
        (preview && (width !== 256 || height > 512))
      )
        return false;
      const count = b[p++];
      if (![1, 3].includes(count) || len !== 8 + 3 * count) return false;
      components = new Map();
      for (let i = 0; i < count; i++) {
        const id = b[p++],
          s = b[p++],
          q = b[p++];
        if (
          components.has(id) ||
          q > 3 ||
          (!i && count === 3 ? ![17, 18, 33, 34].includes(s) : s !== 17)
        )
          return false;
        mx = Math.max(mx, s >> 4);
        my = Math.max(my, s & 15);
        components.set(id, { q, blocks: (s >> 4) * (s & 15) });
      }
    } else if (marker === 218) {
      const count = b[p++],
        scan = [];
      if (!components || count !== components.size || len !== 6 + 2 * count)
        return false;
      for (let i = 0; i < count; i++) {
        const id = b[p++],
          pair = b[p++],
          comp = components.get(id);
        const dc = tables.get(pair >> 4),
          ac = tables.get(16 + (pair & 15));
        if (!comp || !quant.has(comp.q) || !dc || !ac) return false;
        components.delete(id);
        for (let k = 0; k < comp.blocks; k++) scan.push([dc, ac]);
      }
      if (b[p++] !== 0 || b[p++] !== 63 || b[p++] !== 0) return false;
      let bits = 0,
        byte = 0;
      function bit() {
        if (!bits) {
          if (p >= b.length - 2) throw Error();
          byte = b[p++];
          if (byte === 255 && b[p++] !== 0) throw Error();
          bits = 8;
        }
        return (byte >> --bits) & 1;
      }
      function symbol(tree) {
        let code = 0;
        for (let i = 0; i < 16; i++) {
          code = code * 2 + bit();
          const row = tree[i];
          if (code >= row[0] && code < row[1]) return b[row[2] + code];
        }
        throw Error();
      }
      const mcus = Math.ceil(width / (8 * mx)) * Math.ceil(height / (8 * my));
      try {
        for (let i = 0; i < mcus; i++)
          for (const [dc, ac] of scan) {
            for (let n = symbol(dc); n; n--) bit();
            for (let k = 1; k < 64;) {
              const v = symbol(ac);
              if (!v) break;
              k += 1 + (v >> 4);
              if (k > 64) return false;
              for (let n = v & 15; n; n--) bit();
            }
          }
        while (bits) if (!bit()) return false;
      } catch {
        return false;
      }
      return p === b.length - 2 && word(p) === 0xffd9;
    } else return false;
  }
  return false;
}
