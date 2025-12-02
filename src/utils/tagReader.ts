import * as mm from 'music-metadata';
import fs from 'fs-extra';

export async function getMetadataFromFile(filePath: string) {
  if (!filePath || !fs.existsSync(filePath)) return { key: null, album: null };

  try {
    const metadata = await mm.parseFile(filePath);
    let key = null;
    const album = metadata.common.album || null;
    
    // 1. Check standard Initial Key
    if ((metadata.common as any).initialKey) key = (metadata.common as any).initialKey;

    // 2. Check Label/Publisher (TPUB often used for Camelot)
    if (!key && metadata.common.label && metadata.common.label.length > 0) {
      key = metadata.common.label[0];
    }

    // 3. Check Grouping (TIT1)
    if (!key) {
        if (metadata.native && metadata.native['ID3v2.3']) {
            const id3 = metadata.native['ID3v2.3'];
            const tit1 = id3.find(tag => tag.id === 'TIT1');
            if (tit1) key = String(tit1.value);
        }
        if (!key && metadata.native && metadata.native['ID3v2.4']) {
            const id3 = metadata.native['ID3v2.4'];
            const tit1 = id3.find(tag => tag.id === 'TIT1');
            if (tit1) key = String(tit1.value);
        }
    }

    // 4. Check Artist field for (8A) pattern
    if (!key && metadata.common.artist) {
      const match = metadata.common.artist.match(/\(([0-9]+[AB])\)/);
      if (match) key = match[1];
    }
    
    return { 
        key, 
        album, 
        artist: metadata.common.artist,
        title: metadata.common.title
    };

  } catch (error) {
    // console.error(`Error reading tags for ${filePath}:`, error);
  }

  return { key: null, album: null, artist: undefined, title: undefined };
}

export async function getKeyFromFile(filePath: string): Promise<string | null> {
    const meta = await getMetadataFromFile(filePath);
    return meta.key;
}

