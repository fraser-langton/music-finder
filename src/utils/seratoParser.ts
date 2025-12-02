import fs from 'fs-extra';

// Constants
const TAG_VRSN = 'vrsn';
const TAG_OENT = 'oent';
const TAG_ADAT = 'adat';

export interface SeratoTrack {
  artist: string;
  title: string;
  album: string; // Added album field
  filename: string;
  deck: number;
  startTime: number;
  key?: string; // Enriched later
}

class BufferReader {
  private buffer: Buffer;
  private offset: number;

  constructor(buffer: Buffer) {
    this.buffer = buffer;
    this.offset = 0;
  }

  readBytes(length: number): Buffer | null {
    if (this.offset + length > this.buffer.length) return null;
    const slice = this.buffer.subarray(this.offset, this.offset + length);
    this.offset += length;
    return slice;
  }

  readInt32BE(): number | null {
    if (this.offset + 4 > this.buffer.length) return null;
    const val = this.buffer.readInt32BE(this.offset);
    this.offset += 4;
    return val;
  }

  isEOF(): boolean {
    return this.offset >= this.buffer.length;
  }
}

function decodeString(buffer: Buffer): string {
  if (buffer.length === 0) return '';

  // Check BOM
  if (buffer.length >= 2) {
    if (buffer[0] === 0xfe && buffer[1] === 0xff) {
      return buffer.swap16().toString('utf16le').replace(/^\uFEFF/, '').replace(/\0/g, '').trim();
    }
    if (buffer[0] === 0xff && buffer[1] === 0xfe) {
      return buffer.toString('utf16le').replace(/^\uFEFF/, '').replace(/\0/g, '').trim();
    }
  }

  // Heuristic: Count nulls for UTF-16 detection
  let nulls = 0;
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] === 0) nulls++;
  }

  // If lots of nulls, likely UTF-16 (BE or LE)
  if (buffer.length > 2 && nulls / buffer.length > 0.4) {
    // Try Big Endian (standard for Serato often)
    // Node.js doesn't support utf16be directly in toString easily without swap,
    // but we can try swapping if it looks BE (even index nulls)
    let evenNulls = 0;
    for (let i = 0; i < buffer.length; i += 2) if (buffer[i] === 0) evenNulls++;
    
    if (evenNulls / (buffer.length / 2) > 0.4) {
       // Big Endian
       try {
         const copy = Buffer.from(buffer);
         copy.swap16();
         return copy.toString('utf16le').replace(/\0/g, '').trim();
       } catch (e) {}
    }
    
    // Little Endian
    try {
        return buffer.toString('utf16le').replace(/\0/g, '').trim();
    } catch (e) {}
  }

  // Fallback to UTF-8 / ASCII
  try {
    return buffer.toString('utf8').replace(/\0/g, '').trim();
  } catch (e) {}

  return buffer.toString('hex');
}

function parseFields(buffer: Buffer): Record<number, Buffer> {
  const reader = new BufferReader(buffer);
  const fields: Record<number, Buffer> = {};

  while (!reader.isEOF()) {
    const tagBuf = reader.readBytes(4);
    if (!tagBuf) break;
    
    const fieldId = tagBuf.readUInt32BE(0);
    const length = reader.readInt32BE();
    if (length === null) break;
    
    const content = reader.readBytes(length);
    if (!content) break;

    fields[fieldId] = content;
  }
  return fields;
}

function parseChunk(reader: BufferReader, tracks: SeratoTrack[]) {
  while (!reader.isEOF()) {
    const tagBuf = reader.readBytes(4);
    if (!tagBuf) break;

    // Check if tag is string or int (though Serato tags like 'vrsn', 'oent' are usually ASCII)
    let tag = tagBuf.toString('utf8');
    // Verify printable ascii
    if (!/^[\x20-\x7E]+$/.test(tag)) {
       // Maybe int ID, but at this level usually string tags
    }

    const length = reader.readInt32BE();
    if (length === null) break;

    const content = reader.readBytes(length);
    if (!content) break;

    if (tag === TAG_OENT) {
      // Parse OENT content
      const oentReader = new BufferReader(content);
      // Expect ADAT
      const subTag = oentReader.readBytes(4);
      if (subTag && subTag.toString('utf8') === TAG_ADAT) {
        const subLen = oentReader.readInt32BE();
        if (subLen !== null) {
          const subContent = oentReader.readBytes(subLen);
          if (subContent) {
            const fields = parseFields(subContent);
            
            // Extract Track Data
            const title = decodeString(fields[6] || Buffer.alloc(0));
            const artist = decodeString(fields[7] || Buffer.alloc(0));
            const album = decodeString(fields[8] || Buffer.alloc(0)); // Field 8 is usually album
            const filename = decodeString(fields[2] || Buffer.alloc(0));
            const deckBuf = fields[31];
            const startBuf = fields[28];

            if (title || artist) {
              tracks.push({
                artist,
                title,
                album,
                filename,
                deck: deckBuf ? deckBuf.readUInt32BE(deckBuf.length - 4 >= 0 ? deckBuf.length - 4 : 0) : 0,
                startTime: startBuf ? startBuf.readUInt32BE(startBuf.length - 4 >= 0 ? startBuf.length - 4 : 0) : 0
              });
            }
          }
        }
      }
    }
  }
}

export async function parseSession(path: string): Promise<SeratoTrack[]> {
  if (!fs.existsSync(path)) return [];
  
  const buffer = await fs.readFile(path);
  const reader = new BufferReader(buffer);
  const tracks: SeratoTrack[] = [];

  parseChunk(reader, tracks);
  
  // Sort by start time
  return tracks.sort((a, b) => a.startTime - b.startTime);
}

