import React, { useState, useEffect, useCallback } from 'react';
import fs from 'fs-extra';
import path from 'path';
import { homedir } from 'os';

const PAIRS_FILE = path.join(homedir(), 'Music', 'good_pairs.json');

export interface Pair {
  artist: string;
  title: string;
  album?: string; // Added album
  filename: string;
  key?: string;
  timestamp: number;
  isReverse?: boolean; // Virtual field for display
  isCacheMatch?: boolean; // Virtual field for cache matches
}

export interface PairsDB {
  [key: string]: Pair[];
}

export function useGoodPairs() {
  const [pairs, setPairs] = useState<PairsDB>({});

  const loadPairs = useCallback(async () => {
    if (fs.existsSync(PAIRS_FILE)) {
      try {
        const data = await fs.readJSON(PAIRS_FILE);
        setPairs(data);
      } catch (e) {
        console.error("Failed to load pairs", e);
      }
    }
  }, []);

  useEffect(() => {
    loadPairs();
  }, [loadPairs]);

  const savePair = async (track1: any, track2: any) => {
    // Determine order: Older first
    let song1 = track1;
    let song2 = track2;
    if (track1.startTime > track2.startTime) {
      song1 = track2;
      song2 = track1;
    }

    const db = await fs.pathExists(PAIRS_FILE) ? await fs.readJSON(PAIRS_FILE) : {};
    
    const key = song1.filename || `${song1.artist} - ${song1.title}`;
    
    if (!db[key]) db[key] = [];
    
    // Check dupes
    const exists = db[key].some((p: any) => p.filename === song2.filename);
    
    if (!exists) {
      db[key].push({
        artist: song2.artist,
        title: song2.title,
        album: song2.album,
        filename: song2.filename,
        key: song2.key,
        timestamp: Date.now() / 1000
      });
      
      await fs.writeJSON(PAIRS_FILE, db, { spaces: 2 });
      setPairs(db);
      return true;
    }
    return false;
  };

  const deletePair = async (track1: any, pairToDelete: Pair) => {
    const db = await fs.pathExists(PAIRS_FILE) ? await fs.readJSON(PAIRS_FILE) : {};
    const key = track1.filename || `${track1.artist} - ${track1.title}`;
    
    // Check if deleting a forward link
    if (db[key]) {
        db[key] = db[key].filter((p: any) => p.filename !== pairToDelete.filename);
        if (db[key].length === 0) delete db[key];
        await fs.writeJSON(PAIRS_FILE, db, { spaces: 2 });
        setPairs(db);
        return true;
    }
    
    // Check if deleting a reverse link (pairToDelete is actually the source key)
    if (pairToDelete.isReverse) {
        const reverseKey = pairToDelete.filename;
        if (db[reverseKey]) {
             db[reverseKey] = db[reverseKey].filter((p: any) => p.filename === track1.filename);
             if (db[reverseKey].length === 0) delete db[reverseKey];
             await fs.writeJSON(PAIRS_FILE, db, { spaces: 2 });
             setPairs(db);
             return true;
        }
    }
    
    return false;
  };

  const getReversePairs = useCallback((targetTrack: any) => {
      if (!targetTrack || !pairs) return [];
      const targetKey = targetTrack.filename || `${targetTrack.artist} - ${targetTrack.title}`;
      
      const reverseMatches: Pair[] = [];
      
      // Iterate over all entries in DB
      Object.entries(pairs).forEach(([sourceKey, pairedTracks]) => {
          // Check if the target track is in the list of paired tracks
          const match = pairedTracks.find(p => p.filename === targetKey);
          if (match) {
              // If found, then the 'sourceKey' is a reverse match for our target track.
              // But we need the full details of 'sourceKey'. 
              // The DB key is just the filename. We need to find the Artist/Title/Key for it.
              // Since the DB structure is key -> [list], we don't explicitly store the metadata of the key track.
              // However, usually when A -> B exists, we might have B -> A or simply infer it.
              // Wait, we only have the filename as key. We might need to look it up or parse it.
              
              // Strategy: We can't easily reconstruct full metadata from just the filename key unless we parse it 
              // or have it cached. BUT, for the purpose of this feature, let's assume the user
              // wants to know "Track A pairs well with [Current Track]".
              // We can return a Pair object constructed from the filename, maybe parsing basic info?
              
              // Actually, 'sourceKey' is likely a full path.
              // Let's try to extract Artist - Title from filename if possible, or just show filename.
              // OR, maybe we can look up if 'sourceKey' exists as a value in some other pair? Unlikely.
              
              // Better approach: Since we parse sessions, we might have seen this track before? No.
              // Let's just return what we have.
              
              // Ideally we would store metadata for the source key too, but we don't.
              // We can try to parse the filename: "/.../Artist - Title.mp3"
              
              const name = path.basename(sourceKey, path.extname(sourceKey));
              // Heuristic split?
              const parts = name.split(' - ');
              const artist = parts.length > 1 ? parts[0] : "Unknown";
              const title = parts.length > 1 ? parts.slice(1).join(' - ') : name;
              
              reverseMatches.push({
                  artist,
                  title,
                  album: undefined, // We don't store album for the source key currently, would need to read file or change DB schema
                  filename: sourceKey,
                  timestamp: match.timestamp, // Use timestamp of the forward link
                  isReverse: true
              });
          }
      });
      return reverseMatches;
  }, [pairs]);

  return { pairs, savePair, deletePair, reloadPairs: loadPairs, getReversePairs };
}

