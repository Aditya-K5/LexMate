/**
 * Pure, side-effect-free PDF 1.4 builder that embeds one or more JPEG images
 * directly via `/Filter /DCTDecode` without re-encoding or external dependencies.
 */

export interface JpegPageInput {
  base64: string;
  width?: number;
  height?: number;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(256).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i += 1) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

export function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padLen = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const byteLen = Math.floor((cleaned.length * 3) / 4) - padLen;
  const out = new Uint8Array(Math.max(0, byteLen));

  let outIdx = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64_LOOKUP[cleaned.charCodeAt(i)];
    const c1 = BASE64_LOOKUP[cleaned.charCodeAt(i + 1)];
    const c2 = BASE64_LOOKUP[cleaned.charCodeAt(i + 2)];
    const c3 = BASE64_LOOKUP[cleaned.charCodeAt(i + 3)];

    if (outIdx < byteLen) out[outIdx++] = (c0 << 2) | (c1 >> 4);
    if (outIdx < byteLen && c2 !== 255) out[outIdx++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (outIdx < byteLen && c3 !== 255) out[outIdx++] = ((c2 & 3) << 6) | c3;
  }

  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += hasB1 ? BASE64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? BASE64_CHARS[b2 & 63] : '=';
  }
  return out;
}

/**
 * Extracts width, height, and channel count from a JPEG Start-Of-Frame marker.
 */
export function parseJpegInfo(
  bytes: Uint8Array,
  fallbackWidth = 1240,
  fallbackHeight = 1754,
): { width: number; height: number; components: number } {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Captured photo is not a valid JPEG image for PDF conversion');
  }

  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // Standalone markers without length
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }

    const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && i + 9 < bytes.length) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6];
      const width = (bytes[i + 7] << 8) | bytes[i + 8];
      const components = bytes[i + 9];
      if (width > 0 && height > 0) {
        return { width, height, components };
      }
    }

    if (segLen < 2) break;
    i += 2 + segLen;
  }

  return { width: fallbackWidth, height: fallbackHeight, components: 3 };
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

/**
 * Builds a standards-compliant multi-page PDF 1.4 binary (`Uint8Array`) from JPEG pages.
 */
export function buildJpegPdfBytes(pages: JpegPageInput[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('At least one photo is required to create a PDF');
  }

  const chunks: Uint8Array[] = [];
  let cursor = 0;
  const push = (buf: Uint8Array) => {
    chunks.push(buf);
    cursor += buf.length;
  };
  const pushStr = (s: string) => push(asciiBytes(s));

  const totalObjects = 2 + pages.length * 3;
  const offsets = new Array<number>(totalObjects + 1).fill(0);

  // Header + binary marker bytes
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object 1: Catalog
  offsets[1] = cursor;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages tree
  const pageRefs = pages.map((_, idx) => `${3 + idx * 3} 0 R`).join(' ');
  offsets[2] = cursor;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${pageRefs} ] /Count ${pages.length} >>\nendobj\n`);

  const margin = 24;
  pages.forEach((page, idx) => {
    const jpegBytes = base64ToBytes(page.base64);
    const { width, height, components } = parseJpegInfo(jpegBytes, page.width, page.height);
    const colorSpace =
      components === 1 ? '/DeviceGray' : components === 4 ? '/DeviceCMYK' : '/DeviceRGB';

    const landscape = width > height;
    const pageW = landscape ? 841.89 : 595.28;
    const pageH = landscape ? 595.28 : 841.89;
    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;
    const scale = Math.min(availW / width, availH / height);
    const drawW = width * scale;
    const drawH = height * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    const pObj = 3 + idx * 3;
    const cObj = 4 + idx * 3;
    const xObj = 5 + idx * 3;

    offsets[pObj] = cursor;
    pushStr(
      `${pObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(
        2,
      )}] /Resources << /XObject << /Im${idx} ${xObj} 0 R >> >> /Contents ${cObj} 0 R >>\nendobj\n`,
    );

    const contentStream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(
      2,
    )} cm\n/Im${idx} Do\nQ\n`;
    offsets[cObj] = cursor;
    pushStr(
      `${cObj} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`,
    );

    offsets[xObj] = cursor;
    pushStr(
      `${xObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    );
    push(jpegBytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefOffset = cursor;
  pushStr(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjects; id += 1) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const merged = new Uint8Array(cursor);
  let writePos = 0;
  for (const chunk of chunks) {
    merged.set(chunk, writePos);
    writePos += chunk.length;
  }
  return merged;
}

export function buildJpegPdfBase64(pages: JpegPageInput[]): { base64: string; size: number } {
  const pdfBytes = buildJpegPdfBytes(pages);
  return {
    base64: bytesToBase64(pdfBytes),
    size: pdfBytes.length,
  };
}
