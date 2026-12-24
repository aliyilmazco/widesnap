/**
 * WideSnap — Lightweight Zero-Dependency GIF89a Encoder
 * Handles color quantization, LZW compression, and GIF89a binary stream construction.
 */

export interface GifFrameOptions {
  delayMs: number;
  transparentColor?: number | null;
}

export class GifEncoder {
  private width: number;
  private height: number;
  private frames: Uint8Array[] = [];
  private loopCount: number;

  constructor(width: number, height: number, loopCount = 0) {
    this.width = Math.round(width);
    this.height = Math.round(height);
    this.loopCount = loopCount;
    this.writeHeader();
  }

  private writeHeader(): void {
    const stream = new ByteArrayStream();
    // Header
    stream.writeBytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // "GIF89a"
    // Logical Screen Descriptor
    stream.writeUint16(this.width);
    stream.writeUint16(this.height);
    stream.writeByte(0x70); // No global color table, 8 bits/pixel color resolution
    stream.writeByte(0);    // Background color index
    stream.writeByte(0);    // Pixel aspect ratio

    // Netscape 2.0 application extension for looping
    if (this.loopCount >= 0) {
      stream.writeByte(0x21); // Extension Introducer
      stream.writeByte(0xff); // Application Extension Label
      stream.writeByte(0x0b); // Block Size (11 bytes)
      stream.writeString("NETSCAPE2.0");
      stream.writeByte(0x03); // Sub-block Size
      stream.writeByte(0x01); // Sub-block ID
      stream.writeUint16(this.loopCount); // Loop count (0 = infinite)
      stream.writeByte(0x00); // Block Terminator
    }

    this.frames.push(stream.toByteArray());
  }

  /**
   * Adds a frame from ImageData or RGBA Uint8ClampedArray.
   */
  public addFrame(imageData: ImageData | Uint8ClampedArray, options: GifFrameOptions): void {
    const data = imageData instanceof Uint8ClampedArray ? imageData : imageData.data;
    const { palette, indexedPixels } = quantizeColors(data, this.width * this.height);
    const delayCentisecs = Math.max(2, Math.round(options.delayMs / 10));

    const stream = new ByteArrayStream();

    // Graphic Control Extension
    stream.writeByte(0x21); // Extension Introducer
    stream.writeByte(0xf9); // Graphic Control Label
    stream.writeByte(0x04); // Block Size
    stream.writeByte(0x04); // Disposal Method: 1 (do not dispose)
    stream.writeUint16(delayCentisecs);
    stream.writeByte(0);    // Transparent color index (none)
    stream.writeByte(0x00); // Block Terminator

    // Image Descriptor
    stream.writeByte(0x2c); // Image Separator
    stream.writeUint16(0);  // Left
    stream.writeUint16(0);  // Top
    stream.writeUint16(this.width);
    stream.writeUint16(this.height);
    stream.writeByte(0x87); // Local Color Table Present, 256 colors (8 bits - 1)

    // Local Color Table (256 * 3 bytes)
    for (let i = 0; i < 256; i++) {
      const idx = i * 3;
      stream.writeByte(palette[idx] ?? 0);
      stream.writeByte(palette[idx + 1] ?? 0);
      stream.writeByte(palette[idx + 2] ?? 0);
    }

    // LZW Image Data
    const lzwMinCodeSize = 8;
    stream.writeByte(lzwMinCodeSize);
    const compressed = lzwEncode(indexedPixels, lzwMinCodeSize);
    stream.writeBytes(compressed);
    stream.writeByte(0x00); // Block Terminator

    this.frames.push(stream.toByteArray());
  }

  /**
   * Finalizes the GIF and returns the complete binary blob.
   */
  public finish(): Blob {
    const stream = new ByteArrayStream();
    stream.writeByte(0x3b); // GIF Trailer
    this.frames.push(stream.toByteArray());

    let totalLength = 0;
    for (const chunk of this.frames) {
      totalLength += chunk.length;
    }

    const output = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of this.frames) {
      output.set(chunk, offset);
      offset += chunk.length;
    }

    return new Blob([output], { type: "image/gif" });
  }
}

class ByteArrayStream {
  private buffer: number[] = [];

  public writeByte(b: number): void {
    this.buffer.push(b & 0xff);
  }

  public writeBytes(bytes: number[] | Uint8Array): void {
    for (let i = 0; i < bytes.length; i++) {
      this.buffer.push(bytes[i] & 0xff);
    }
  }

  public writeUint16(v: number): void {
    this.writeByte(v & 0xff);
    this.writeByte((v >> 8) & 0xff);
  }

  public writeString(s: string): void {
    for (let i = 0; i < s.length; i++) {
      this.writeByte(s.charCodeAt(i));
    }
  }

  public toByteArray(): Uint8Array {
    return new Uint8Array(this.buffer);
  }
}

/**
 * Fast Color Quantizer: extracts a 256-color palette and maps pixels to color indices.
 * Uses 5-bit color space binning for speed and quality.
 */
function quantizeColors(
  rgba: Uint8ClampedArray | Uint8Array,
  numPixels: number,
): { palette: Uint8Array; indexedPixels: Uint8Array } {
  const palette = new Uint8Array(256 * 3);
  const indexedPixels = new Uint8Array(numPixels);

  // Histogram in 5-bit color space (32x32x32 = 32768 bins)
  const bins = new Uint32Array(32768);
  const colorMap = new Map<number, number>();

  for (let i = 0; i < numPixels; i++) {
    const idx = i * 4;
    const r5 = rgba[idx] >> 3;
    const g5 = rgba[idx + 1] >> 3;
    const b5 = rgba[idx + 2] >> 3;
    const bin = (r5 << 10) | (g5 << 5) | b5;
    bins[bin]++;
  }

  // Find top 256 most frequent bins
  const sortedBins: Array<{ bin: number; count: number }> = [];
  for (let b = 0; b < 32768; b++) {
    if (bins[b] > 0) {
      sortedBins.push({ bin: b, count: bins[b] });
    }
  }
  sortedBins.sort((a, b) => b.count - a.count);

  const numColors = Math.min(256, sortedBins.length);
  for (let i = 0; i < numColors; i++) {
    const b = sortedBins[i].bin;
    const r = ((b >> 10) & 0x1f) << 3;
    const g = ((b >> 5) & 0x1f) << 3;
    const bl = (b & 0x1f) << 3;

    palette[i * 3] = r;
    palette[i * 3 + 1] = g;
    palette[i * 3 + 2] = bl;
    colorMap.set(b, i);
  }

  // If fewer than 256 colors, fill remaining palette entries with 0
  for (let i = numColors; i < 256; i++) {
    palette[i * 3] = 0;
    palette[i * 3 + 1] = 0;
    palette[i * 3 + 2] = 0;
  }

  // Map each pixel to nearest palette index
  for (let i = 0; i < numPixels; i++) {
    const idx = i * 4;
    const r5 = rgba[idx] >> 3;
    const g5 = rgba[idx + 1] >> 3;
    const b5 = rgba[idx + 2] >> 3;
    const bin = (r5 << 10) | (g5 << 5) | b5;

    const mapped = colorMap.get(bin);
    if (mapped !== undefined) {
      indexedPixels[i] = mapped;
    } else {
      // Find nearest color in palette using Euclidean distance
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const bl = rgba[idx + 2];
      let nearestIdx = 0;
      let minDistance = Infinity;

      for (let c = 0; c < numColors; c++) {
        const pr = palette[c * 3];
        const pg = palette[c * 3 + 1];
        const pb = palette[c * 3 + 2];
        const dist = (r - pr) * (r - pr) + (g - pg) * (g - pg) + (bl - pb) * (bl - pb);
        if (dist < minDistance) {
          minDistance = dist;
          nearestIdx = c;
          if (dist === 0) break;
        }
      }
      colorMap.set(bin, nearestIdx);
      indexedPixels[i] = nearestIdx;
    }
  }

  return { palette, indexedPixels };
}

/**
 * Standard GIF LZW Encoder with Sub-block Packets
 */
function lzwEncode(indexedPixels: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = clearCode + 2;

  // LZW Dictionary using trie/hash map
  const dictionary = new Map<string, number>();

  function resetDictionary(): void {
    dictionary.clear();
    for (let i = 0; i < clearCode; i++) {
      dictionary.set(String(i), i);
    }
    codeSize = minCodeSize + 1;
    nextCode = clearCode + 2;
  }

  resetDictionary();

  const output: number[] = [];
  let curBits = 0;
  let curBitsCount = 0;

  function writeCode(code: number): void {
    curBits |= code << curBitsCount;
    curBitsCount += codeSize;

    while (curBitsCount >= 8) {
      output.push(curBits & 0xff);
      curBits >>= 8;
      curBitsCount -= 8;
    }
  }

  writeCode(clearCode);

  let prefix = "";
  for (let i = 0; i < indexedPixels.length; i++) {
    const pixel = indexedPixels[i];
    const key = prefix === "" ? String(pixel) : `${prefix},${pixel}`;

    if (dictionary.has(key)) {
      prefix = key;
    } else {
      writeCode(dictionary.get(prefix)!);

      if (nextCode < 4096) {
        dictionary.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeCode(clearCode);
        resetDictionary();
      }

      prefix = String(pixel);
    }
  }

  if (prefix !== "") {
    writeCode(dictionary.get(prefix)!);
  }

  writeCode(eoiCode);

  if (curBitsCount > 0) {
    output.push(curBits & 0xff);
  }

  // Pack into GIF sub-blocks (max 254 bytes per block)
  const packed: number[] = [];
  let offset = 0;
  while (offset < output.length) {
    const chunkSize = Math.min(254, output.length - offset);
    packed.push(chunkSize);
    for (let j = 0; j < chunkSize; j++) {
      packed.push(output[offset + j]);
    }
    offset += chunkSize;
  }

  return new Uint8Array(packed);
}
