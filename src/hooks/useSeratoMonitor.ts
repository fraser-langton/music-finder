import React, { useState, useEffect, useRef } from 'react';
import path from 'path';
import fs from 'fs-extra';
import { homedir } from 'os';
import chokidar from 'chokidar';
import { parseSession, SeratoTrack } from '../utils/seratoParser.js';
import { getMetadataFromFile } from '../utils/tagReader.js';
import { scanCache } from '../utils/cacheScanner.js';

const SERATO_DIR = path.join(homedir(), 'Music', '_Serato_');
const SESSIONS_DIR = path.join(SERATO_DIR, 'History', 'Sessions');

export function useSeratoMonitor() {
  const [sessionFile, setSessionFile] = useState<string | null>(null);
  const [deck1, setDeck1] = useState<SeratoTrack | null>(null);
  const [deck2, setDeck2] = useState<SeratoTrack | null>(null);
  const [tracks, setTracks] = useState<SeratoTrack[]>([]);

  // 1. Find latest session
  useEffect(() => {
    const findLatest = async () => {
      if (!fs.existsSync(SESSIONS_DIR)) return;
      const files = await fs.readdir(SESSIONS_DIR);
      const sessions = files.filter(f => f.endsWith('.session'));
      
      let latestFile = null;
      let latestTime = 0;

      for (const file of sessions) {
        const fullPath = path.join(SESSIONS_DIR, file);
        const stat = await fs.stat(fullPath);
        if (stat.mtimeMs > latestTime) {
          latestTime = stat.mtimeMs;
          latestFile = fullPath;
        }
      }
      
      if (latestFile && latestFile !== sessionFile) {
        setSessionFile(latestFile);
      }
    };

    findLatest();
    
    // Watch for new sessions
    const watcher = chokidar.watch(SESSIONS_DIR, { ignoreInitial: true });
    watcher.on('add', (path) => {
       if (path.endsWith('.session')) {
         setSessionFile(path);
       }
    });

    return () => { watcher.close(); };
  }, []);

  // Trigger Cache Scan on mount
  useEffect(() => {
      scanCache();
  }, []);

  // 2. Watch session file content
  useEffect(() => {
    if (!sessionFile) return;

    const update = async () => {
        const parsed = await parseSession(sessionFile);
        
        // Enrich with Keys if missing
        // We only enrich the latest ones to save IO
        const d1 = getLatestOnDeck(parsed, 1);
        const d2 = getLatestOnDeck(parsed, 2);

        if (d1) {
            const meta = await getMetadataFromFile(d1.filename);
            if (!d1.key && meta.key) d1.key = meta.key;
            if (!d1.album && meta.album) d1.album = meta.album;
        }
        if (d2) {
            const meta = await getMetadataFromFile(d2.filename);
            if (!d2.key && meta.key) d2.key = meta.key;
            if (!d2.album && meta.album) d2.album = meta.album;
        }

        setTracks(parsed);
        setDeck1(d1);
        setDeck2(d2);
    };

    update(); // Initial read

    const watcher = chokidar.watch(sessionFile);
    watcher.on('change', update);

    return () => { watcher.close(); };
  }, [sessionFile]);

  return { deck1, deck2, sessionFile };
}

function getLatestOnDeck(tracks: SeratoTrack[], deckId: number): SeratoTrack | null {
  // Tracks are sorted by start time ascending
  for (let i = tracks.length - 1; i >= 0; i--) {
    if (tracks[i].deck === deckId) return tracks[i];
  }
  return null;
}

