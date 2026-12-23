// Reads Radiance .hdr pictures (RGBE, run-length coded) into linear floats.
import { readFileSync } from 'node:fs';

/** @returns {{ width: number, height: number, data: Float32Array }} rows from the top, RGB per pixel */
export function readHDR(path) {
  const buf = readFileSync(path);
  let pos = 0;
  const line = () => {
    let end = pos;
    while (end < buf.length && buf[end] !== 10) end++;
    const s = buf.toString('latin1', pos, end);
    pos = end + 1;
    return s;
  };
  if (!line().startsWith('#?')) throw new Error(`${path} is not a Radiance picture`);
  for (;;) {
    const l = line();
    if (l === '') break;
  }
  const size = line().match(/^-Y (\d+) \+X (\d+)$/);
  if (!size) throw new Error('Only -Y +X pictures are read');
  const height = Number(size[1]);
  const width = Number(size[2]);
  const data = new Float32Array(width * height * 3);
  const row = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (buf[pos] === 2 && buf[pos + 1] === 2 && ((buf[pos + 2] << 8) | buf[pos + 3]) === width) {
      pos += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < width) {
          let n = buf[pos++];
          if (n > 128) {
            n -= 128;
            const v = buf[pos++];
            for (let i = 0; i < n; i++) row[(x++) * 4 + c] = v;
          } else {
            for (let i = 0; i < n; i++) row[(x++) * 4 + c] = buf[pos++];
          }
        }
      }
    } else {
      // not run-length coded
      for (let x = 0; x < width * 4; x++) row[x] = buf[pos++];
    }
    let o = y * width * 3;
    for (let x = 0; x < width; x++) {
      const e = row[x * 4 + 3];
      const f = e ? Math.pow(2, e - 136) : 0;
      data[o++] = row[x * 4] * f;
      data[o++] = row[x * 4 + 1] * f;
      data[o++] = row[x * 4 + 2] * f;
    }
  }
  return { width, height, data };
}
