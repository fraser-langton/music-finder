import fs from 'fs-extra';
import path from 'path';
import { getMetadataFromFile } from './tagReader.js';

const CACHE_DIR = '/Users/fraser.langton/Music/soundcloud/CACHE';

export interface CacheTrack {
  filename: string;
  artist: string;
  title: string;
  album: string;
  key?: string;
}

let cacheIndex: CacheTrack[] = [];
let isScanning = false;

export async function scanCache() {
  if (isScanning) return;
  isScanning = true;
  console.log("Scanning cache..."); // Will appear in logs if we had them, harmless here

  try {
    if (!fs.existsSync(CACHE_DIR)) return;
    
    const files = await fs.readdir(CACHE_DIR);
    const mp3s = files.filter(f => f.toLowerCase().endsWith('.mp3'));
    
    const results = await Promise.all(mp3s.map(async (file) => {
        const fullPath = path.join(CACHE_DIR, file);
        const meta = await getMetadataFromFile(fullPath);
        
        // We can try to parse artist/title from filename if tag missing
        // Format seems to be: [id=...] Artist - Title.mp3
        // But let's rely on tags or simple filename fallback for now
        let title = path.basename(file, '.mp3');
        let artist = "Unknown";
        
        // Simple parse of filename for display if needed
        // [id=2022409297] Wicked Sound.mp3
        const match = file.match(/^\[id=[^\]]+\]\s+(.+)(\.mp3)$/i);
        if (match) {
            title = match[1];
        }

        // Assume tag exists, if not ignore as per user request
        if (!meta.album) return null;

        const result: CacheTrack = {
            filename: fullPath,
            artist: meta.artist || artist,
            title: meta.title || title,
            album: meta.album,
            key: meta.key || undefined
        };
        return result;
    }));
    
    // Filter out nulls
    cacheIndex = results.filter((r): r is CacheTrack => r !== null);
  } catch (e) {
      // console.error("Error scanning cache", e);
  } finally {
      isScanning = false;
  }
}

export function getCacheIndex() {
    return cacheIndex;
}

export function findMatches(targetAlbum: string, targetKey?: string): CacheTrack[] {
    if (!targetAlbum || !cacheIndex.length) return [];
    
    // Split target albums by comma
    const albums = targetAlbum.split(',').map(a => a.trim().toLowerCase()).filter(a => a.length > 0);
    if (albums.length === 0) return [];

    return cacheIndex.filter(track => {
        if (!track.album) return false;
        // Check key match if target key provided (exact match for now)
        if (targetKey && track.key !== targetKey) return false;
        
        const trackAlbums = track.album.split(',').map(a => a.trim().toLowerCase());
        // Check if any overlap
        return albums.some(a => trackAlbums.includes(a));
    });
}

