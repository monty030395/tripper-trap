// The barcode wall, shared by the app (index.html) and the printable sheet (barcodes.html).
// Codes are one digit or lowercase letter: fastest scan, no Shift key, and simultaneous scans can be split apart.
// Zones are listed left to right as they hang on the wall; the screen mirrors that order.

// Each of these sits at the bottom of its zone and silences only that zone, so you can
// clear the drums and build them back up without touching the chord (or the other way round).
// Escape on the laptop still stops both at once.
const STOP_DRUMS = { code: 'y', label: 'Stop Drums', stop: 'drums', hint: 'Stops every drum loop that is playing', color: '#ffffff', power: 0.6 };
const STOP_CHORDS = { code: 'z', label: 'Stop Chords', stop: 'chords', hint: 'Stops whatever chord is ringing', color: '#ffffff', power: 0.6 };

const WALL = {
  bpm: 140,
  key: 'A minor',
  zones: [
    {
      id: 'drums',
      name: 'Drums',
      hint: 'Scan to start a loop, scan again to drop it',
      color: '#ff3b5c',
      // Every drum is a loop. Pattern = one bar of 16th notes, beats at 1 . . . 2 . . . 3 . . . 4 . . .
      // X = accented hit, x = soft hit, . = rest. Loops stay locked to the bar, so any mix lines up.
      triggers: [
        { code: '1', label: 'Kick', voice: 'kick', color: '#ff3b5c', power: 1.0, pattern: 'X...X...X...X...' },
        { code: '2', label: 'Hard Kick', voice: 'hardKick', color: '#ff1f1f', power: 1.0, pattern: 'X...X...X...X...' },
        { code: '3', label: 'Snare', voice: 'snare', color: '#ffd23f', power: 0.8, pattern: '....X..x.x..X..x' },
        { code: '4', label: 'Clap', voice: 'clap', color: '#ffb13f', power: 0.75, pattern: '........X.......' },
        { code: '5', label: 'Closed Hat', voice: 'closedHat', color: '#fff27a', power: 0.3, pattern: '..X...X...X...X.' },
        { code: '6', label: 'Open Hat', voice: 'openHat', color: '#fff6b0', power: 0.45, pattern: 'x.X.x.X.x.X.x.X.' },
        // Toms play as bongos: High chatters, Mid answers, Low lands the open tones on beat 4 like a conga tumbao.
        { code: '7', label: 'Low Tom', voice: 'lowTom', color: '#ff7a3f', power: 0.7, pattern: '......x.....X.X.' },
        { code: '8', label: 'Mid Tom', voice: 'midTom', color: '#ff8f57', power: 0.6, pattern: '..X.......X..x..' },
        { code: '9', label: 'High Tom', voice: 'highTom', color: '#ffa570', power: 0.5, pattern: 'X..xX.x.X..xX.x.' },
        { code: '0', label: 'Clave', voice: 'clave', color: '#ffe9c4', power: 0.35, pattern: 'X..x..x...x.x...' },
        STOP_DRUMS,
      ],
    },
    {
      id: 'chords',
      name: 'Bass & Chords',
      hint: 'Rings until you scan it again or scan another chord',
      color: '#8c3fff',
      triggers: [
        { code: 'a', label: 'Am', bass: 'A1', chord: ['A3', 'C4', 'E4'] },
        { code: 'f', label: 'F', bass: 'F1', chord: ['F3', 'A3', 'C4'] },
        { code: 'c', label: 'C', bass: 'C2', chord: ['G3', 'C4', 'E4'] },
        { code: 'g', label: 'G', bass: 'G1', chord: ['G3', 'B3', 'D4'] },
        { code: 'd', label: 'Dm', bass: 'D2', chord: ['F3', 'A3', 'D4'] },
        { code: 'e', label: 'Em', bass: 'E2', chord: ['G3', 'B3', 'E4'] },
        STOP_CHORDS,
      ],
    },
    {
      id: 'melody',
      name: 'Melody',
      hint: 'One note per scan, low to high',
      color: '#3fffc0',
      triggers: ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6', 'D6', 'E6', 'F6', 'G6', 'A6']
        .map((note, i) => ({ code: 'hijklmnopqrstuv'[i], label: note, note })),
    },
  ],
};
