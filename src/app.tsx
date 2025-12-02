import React, { useState, useRef } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import { exec } from 'child_process';
import { useSeratoMonitor } from './hooks/useSeratoMonitor.js';
import { useGoodPairs } from './hooks/useGoodPairs.js';
import { DeckView, DeckHandle } from './components/DeckView.js';

export const App: React.FC = () => {
  const { exit } = useApp();
  const { deck1, deck2, sessionFile } = useSeratoMonitor();
  const { pairs, savePair, deletePair, getReversePairs } = useGoodPairs();
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  
  // Focus state: 0 = Deck 1, 1 = Deck 2
  const [activeDeck, setActiveDeck] = useState(0);
  
  const deck1Ref = useRef<DeckHandle>(null);
  const deck2Ref = useRef<DeckHandle>(null);

  useInput((input, key) => {
    if (input === 'q') {
      exit();
    }
    
    if (key.tab) {
        setActiveDeck(prev => (prev === 0 ? 1 : 0));
    }
    
    if (key.upArrow) {
        if (activeDeck === 0) deck1Ref.current?.scrollUp();
        else deck2Ref.current?.scrollUp();
    }
    
    if (key.downArrow) {
        if (activeDeck === 0) deck1Ref.current?.scrollDown();
        else deck2Ref.current?.scrollDown();
    }

    if (confirming) {
        if (input === 'y') {
            if (deck1 && deck2) {
                savePair(deck1, deck2).then(saved => {
                    if (saved) setMessage('Saved pair!');
                    else setMessage('Pair already exists.');
                });
            }
            setConfirming(false);
            setTimeout(() => setMessage(null), 2000);
        } else if (input === 'n') {
            setMessage('Cancelled.');
            setConfirming(false);
            setTimeout(() => setMessage(null), 2000);
        }
        return;
    }

    if (deleting) {
        if (input === 'y') {
            const deck = activeDeck === 0 ? deck1 : deck2;
            const ref = activeDeck === 0 ? deck1Ref : deck2Ref;
            const pair = ref.current?.getSelectedPair();
            
            if (deck && pair) {
                deletePair(deck, pair).then(deleted => {
                    if (deleted) setMessage('Deleted pair.');
                    else setMessage('Failed to delete.');
                });
            }
            setDeleting(false);
            setTimeout(() => setMessage(null), 2000);
        } else if (input === 'n') {
            setMessage('Cancelled delete.');
            setDeleting(false);
            setTimeout(() => setMessage(null), 2000);
        }
        return;
    }

    if (input === 'p') {
        if (deck1 && deck2) {
            setConfirming(true);
        } else {
            setMessage('Need two tracks playing to pair.');
            setTimeout(() => setMessage(null), 2000);
        }
    }
    
    if (input === 'd') {
        const ref = activeDeck === 0 ? deck1Ref : deck2Ref;
        const pair = ref.current?.getSelectedPair();
        if (pair) {
            setDeleting(true);
        } else {
            setMessage('No pair selected to delete.');
            setTimeout(() => setMessage(null), 2000);
        }
    }
    
    if (input === 'c') {
        const ref = activeDeck === 0 ? deck1Ref : deck2Ref;
        const pair = ref.current?.getSelectedPair();
        
        const textToCopy = pair ? pair.title : (activeDeck === 0 ? deck1?.title : deck2?.title);
        
        if (textToCopy) {
            const proc = exec('pbcopy');
            if (proc.stdin) {
                proc.stdin.write(textToCopy);
                proc.stdin.end();
                setMessage('Copied to clipboard!');
                setTimeout(() => setMessage(null), 2000);
            }
        } else {
            setMessage('Nothing to copy.');
            setTimeout(() => setMessage(null), 2000);
        }
    }
  });

  if (!sessionFile) {
      return <Text>Waiting for Serato session...</Text>;
  }

  const getPairs = (track: any) => {
      if (!track) return [];
      const key = track.filename || `${track.artist} - ${track.title}`;
      const forward = pairs[key] || [];
      const reverse = getReversePairs(track);
      return [...forward, ...reverse];
  };

  return (
    <Box flexDirection="column" padding={1}>
      <Box flexDirection="column" marginTop={1}>
        {deck1 ? (
            <DeckView 
                ref={deck1Ref}
                track={deck1} 
                label="Deck 1" 
                pairs={getPairs(deck1)} 
                isActive={activeDeck === 0}
            />
        ) : (
            <Text>Deck 1: (Empty)</Text>
        )}
        
        <Box height={1} />

        {deck2 ? (
            <DeckView 
                ref={deck2Ref}
                track={deck2} 
                label="Deck 2" 
                pairs={getPairs(deck2)}
                isActive={activeDeck === 1}
            />
        ) : (
            <Text>Deck 2: (Empty)</Text>
        )}
      </Box>

      <Box marginTop={1} borderStyle="single" borderColor={confirming || deleting ? 'yellow' : 'gray'}>
        {confirming ? (
            <Box flexDirection="column">
                <Text color="yellow" bold>Confirm Pair? (y/n)</Text>
                <Text>  1: {deck1?.title}</Text>
                <Text>  2: {deck2?.title}</Text>
            </Box>
        ) : deleting ? (
            <Box flexDirection="column">
                <Text color="red" bold>Delete Pair? (y/n)</Text>
                <Text>  Are you sure you want to remove this pair?</Text>
            </Box>
        ) : (
            <Text>{message || "Commands: [p] Pair  [d] Delete  [c] Copy  [q] Quit  [TAB] Switch Deck  [↑/↓] Scroll"}</Text>
        )}
      </Box>
    </Box>
  );
};

