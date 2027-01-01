import { PlainError } from '../core/util/words.ts';

/** Google Calendar exports a .zip of .ics files. This reads just enough of the format to open one. */
const MAX_BYTES = 50_000_000;

export async function unzipCalendars(bytes: Uint8Array<ArrayBuffer>): Promise<Array<{ name: string; text: string }>> {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    const out: Array<{ name: string; text: string }> = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const method = view.getUint16(at + 10, true);
      const size = view.getUint32(at + 20, true);
      const nameLength = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      const local = view.getUint32(at + 42, true);
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (!name.toLowerCase().endsWith('.ics')) continue;
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(from, from + size);
      const text = method === 0 ? new TextDecoder().decode(data) : await inflate(data, MAX_BYTES - total);
      total += text.length;
      if (total > MAX_BYTES) throw new TooLarge();
      out.push({ name: name.split('/').pop()!, text });
    }
    return out;
  } catch (e) {
    throw e instanceof TooLarge ? e : new PlainError('This zip file could not be read. Try unzipping it and adding the .ics files.');
  }
}

class TooLarge extends PlainError {
  constructor() {
    super('This zip file is too large to open here.');
  }
}

async function inflate(data: Uint8Array<ArrayBuffer>, limit: number): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    bytes += r.value.length;
    if (bytes > limit) {
      void reader.cancel();
      throw new TooLarge();
    }
    text += decoder.decode(r.value, { stream: true });
  }
  return text + decoder.decode();
}
