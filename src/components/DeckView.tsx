import React, { forwardRef, useImperativeHandle } from 'react';
import { Box, Text } from 'ink';
import { SeratoTrack } from '../utils/seratoParser.js';
import { Pair } from '../hooks/useGoodPairs.js';
import { getKeyFromFile, getMetadataFromFile } from '../utils/tagReader.js';

import { findMatches } from '../utils/cacheScanner.js';

interface Props {
  track: SeratoTrack;
  label: string;
  pairs: Pair[];
  isActive?: boolean; // If this deck is currently focused for scrolling
}

export interface DeckHandle {
  scrollUp: () => void;
  scrollDown: () => void;
  getSelectedPair: () => Pair | null;
}

export const DeckView = forwardRef<DeckHandle, Props>(({ track, label, pairs, isActive }, ref) => {
  const [timeAgo, setTimeAgo] = React.useState<string>('');
  const [pairsWithKeys, setPairsWithKeys] = React.useState<Pair[]>(pairs);
  
  // Selected Index (Cursor)
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  // Viewport Start Index (Scroll position)
  const [startIndex, setStartIndex] = React.useState(0);
  
  const PAGE_SIZE = 5;

  useImperativeHandle(ref, () => ({
    scrollUp: () => {
        setSelectedIndex(prev => {
            const next = Math.max(0, prev - 1);
            if (next < startIndex) setStartIndex(next);
            return next;
        });
    },
    scrollDown: () => {
        setSelectedIndex(prev => {
            const max = pairsWithKeys.length - 1;
            if (max < 0) return 0;
            const next = Math.min(max, prev + 1);
            if (next >= startIndex + PAGE_SIZE) setStartIndex(next - PAGE_SIZE + 1);
            return next;
        });
    },
    getSelectedPair: () => {
        if (pairsWithKeys.length > 0 && selectedIndex >= 0 && selectedIndex < pairsWithKeys.length) {
            return pairsWithKeys[selectedIndex];
        }
        return null;
    }
  }));

  React.useEffect(() => {
    setSelectedIndex(0);
    setStartIndex(0);
  }, [track.filename]);

  // Ensure selection is valid when pairs list changes (e.g. shrinks)
  React.useEffect(() => {
      if (selectedIndex >= pairsWithKeys.length && pairsWithKeys.length > 0) {
          setSelectedIndex(pairsWithKeys.length - 1);
      }
  }, [pairsWithKeys.length]);

  React.useEffect(() => {
    const timer = setInterval(() => {
      const ago = Math.floor(Date.now() / 1000 - track.startTime);
      const str = ago < 3600 ? `${ago}s` : `${Math.floor(ago/60)}m`;
      setTimeAgo(str);
    }, 1000);
    return () => clearInterval(timer);
  }, [track.startTime]);

  // Enrich pairs with keys and albums if missing
  React.useEffect(() => {
    let mounted = true;
    const enrich = async () => {
       // 1. Saved Pairs
       const enriched = await Promise.all(pairs.map(async p => {
           if (p.key && p.album) return p;
           
           const meta = await getMetadataFromFile(p.filename);
           return { 
               ...p, 
               key: p.key || meta.key || undefined,
               album: p.album || meta.album || undefined
           };
       }));
       
       // 2. Album Matches from Cache
       if (track.album) {
           const matches = findMatches(track.album, track.key);
           matches.forEach(m => {
               // Prevent duplicates if already in good pairs
               if (!enriched.some(p => p.filename === m.filename)) {
                   enriched.push({
                       artist: m.artist || "Unknown",
                       title: m.title || "Unknown",
                       album: m.album,
                       filename: m.filename,
                       key: m.key,
                       timestamp: 0, // Virtual
                       isReverse: false, // Treated as forward for now
                       isCacheMatch: true // Flag for coloring
                   });
               }
           });
       }

       if (mounted) setPairsWithKeys(enriched);
    };
    enrich();
    return () => { mounted = false; };
  }, [pairs, track.album, track.key]);

  const keyStr = track.key ? `[${track.key}] ` : '';
  const albumStr = track.album ? ` (${track.album})` : '';
  
  const visiblePairs = pairsWithKeys.slice(startIndex, startIndex + PAGE_SIZE);
  const hasMoreUp = startIndex > 0;
  const hasMoreDown = startIndex + PAGE_SIZE < pairsWithKeys.length;

  return (
    <Box flexDirection="column" marginBottom={1} borderStyle={isActive ? "round" : undefined} borderColor="blue" paddingX={isActive ? 1 : 0}>
      <Text bold color="blue">{label} <Text color="gray">({timeAgo} ago)</Text></Text>
      <Text>  {keyStr}{track.title}<Text color="gray">{albumStr}</Text></Text>
      
      {pairsWithKeys.length > 0 && (
        <Box flexDirection="column" marginLeft={2} marginTop={0}>
          <Text color="green">Good Pairs {isActive ? "(Use Arrows)" : ""}:</Text>
          
          {hasMoreUp && <Text color="gray">  ▲ ...</Text>}
          
          {visiblePairs.map((p, i) => {
            const absoluteIndex = startIndex + i;
            const isSelected = isActive && absoluteIndex === selectedIndex;
            
            let color = "green";
            if (p.isReverse) color = "cyan";
            if ((p as any).isCacheMatch) color = "yellow";

            const albumPairStr = p.album ? ` (${p.album})` : '';
            
            return (
                <Box key={i}>
                    <Text color={color} bold={isSelected} underline={isSelected}>
                    {isSelected ? '> ' : '    -> '}{p.key ? `[${p.key}] ` : ''}{p.title}{albumPairStr}
                    </Text>
                </Box>
            );
          })}
          
          {hasMoreDown && <Text color="gray">  ▼ ...</Text>}
        </Box>
      )}
    </Box>
  );
});
