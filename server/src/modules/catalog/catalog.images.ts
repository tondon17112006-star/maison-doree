import { inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { AppError } from '../../middlewares/error-handler.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 8_000_000;
const invalid = () => new AppError(415, 'IMAGE_INVALID', 'Chỉ nhận ảnh JPEG/PNG hợp lệ, tối đa 5 MB và 8 triệu pixel; PNG cần RGB/RGBA 8-bit, không interlace.');
function dimensions(width: number, height: number) { if (!width || !height || width * height > MAX_PIXELS || width > 8192 || height > 8192) throw invalid(); }
export function normalizeMenuImage(input: Buffer, mime: string) {
  if (!Buffer.isBuffer(input) || !input.length || input.length > MAX_IMAGE_BYTES) throw new AppError(413, 'IMAGE_TOO_LARGE', 'Ảnh tối đa 5 MB.');
  try {
    let decoded: { width: number; height: number; data: Uint8Array };
    if (mime === 'image/png' && input.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      if (input.length < 45 || input.toString('ascii', 12, 16) !== 'IHDR' || input.readUInt32BE(8) !== 13) throw invalid();
      const width = input.readUInt32BE(16), height = input.readUInt32BE(20), color = input[25]; dimensions(width, height);
      if (input[24] !== 8 || ![2, 6].includes(color!) || input[26] !== 0 || input[27] !== 0 || input[28] !== 0) throw invalid();
      let at = 8, chunks = 0, ended = false; const data: Buffer[] = [];
      while (at + 12 <= input.length && chunks++ < 1024) {
        const length = input.readUInt32BE(at), kind = input.toString('ascii', at + 4, at + 8);
        if (length > input.length - at - 12 || ['acTL', 'fcTL', 'fdAT'].includes(kind) || (kind === 'IHDR' && at !== 8)) throw invalid();
        if (kind === 'IDAT') data.push(input.subarray(at + 8, at + 8 + length));
        at += length + 12;
        if (kind === 'IEND') { if (length !== 0 || at !== input.length) throw invalid(); ended = true; break; }
      }
      if (!ended || !data.length) throw invalid();
      const expected = height * (1 + width * (color === 6 ? 4 : 3));
      if (inflateSync(Buffer.concat(data), { maxOutputLength: expected }).length !== expected) throw invalid();
      decoded = PNG.sync.read(input, { checkCRC: true });
    } else if (mime === 'image/jpeg' && input[0] === 255 && input[1] === 216 && input[2] === 255) {
      decoded = jpeg.decode(input, { useTArray: true, formatAsRGBA: true, tolerantDecoding: false, maxResolutionInMP: 8, maxMemoryUsageInMB: 96 });
    } else throw invalid();
    dimensions(decoded.width, decoded.height);
    if (decoded.data.length !== decoded.width * decoded.height * 4) throw invalid();
    const scale = Math.min(1, 1280 / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale)), height = Math.max(1, Math.round(decoded.height * scale));
    const pixels = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const from = (Math.min(decoded.height - 1, Math.floor(y / scale)) * decoded.width + Math.min(decoded.width - 1, Math.floor(x / scale))) * 4;
      const to = (y * width + x) * 4; for (let c = 0; c < 4; c++) pixels[to + c] = decoded.data[from + c]!;
    }
    const output = new PNG({ width, height }); output.data = pixels;
    const buffer = PNG.sync.write(output, { colorType: 6, inputColorType: 6, bitDepth: 8 });
    return { buffer, width, height, mimeType: 'image/png' as const };
  } catch (error) { if (error instanceof AppError) throw error; throw invalid(); }
}
