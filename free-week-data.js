// Week 1 of The Base Builder Bible, as given away at /base-builder/free-week.
// One list, read by the thank-you page (window.BB_FREE_WEEK) and by the
// email (netlify/functions/free-week.js). Every word here is from the book:
// do not write a session in from memory. House rule: no em dashes.
//
// ready stays false until all three starts are filled in from the book. While
// it is false the sign-up function refuses, so a half-filled week never goes out.
//
// A session: { day, tag (optional), name, mins, unit, what, note }.
(function (root) {
  var TEST_23 = [
    'Pick a flat route you can come back to in eight weeks. A track, a path or a nice boring loop will do.',
    'Warm up for 10 minutes. Start 2: brisk walk. Start 3: very easy jog.',
    'Run for 20 minutes (Start 2) or 30 minutes (Start 3) at the top of your Zone 2 range. Keep that heart rate as steady as you reasonably can while staying conversational.',
    'Record your average pace and average heart rate. Save them somewhere you’ll actually remember.',
    'Repeat it in Week 8. Same route, same duration, same target heart rate, similar weather and time of day, and the same shoes if possible.'
  ];
  var D = {
    ready: false,
    order: ['zero', 'going', 'engine'],
    plans: {
      zero: {
        no: '01', start: 'Start 1', name: 'From zero', minutes: 78,
        now: 'You can’t run for 10 minutes without stopping, or holding a conversation feels wildly optimistic.',
        title: 'Find your easy',
        focus: 'Our first job is to find an effort you can actually sustain. Spoiler: it’ll probably be slower than you think.',
        sessions: [
          { day: 'Monday', tag: 'Base Test', name: 'Base Test + run-walk', mins: 24, unit: 'mins run-walk',
            what: 'Base Test, then 5-min warm-up walk → 8 × 1 min run + 2 min walk → 5-min cool-down walk',
            note: 'Do the Base Test first and write down the time. Then keep each one-minute run slow enough to chat.' },
          { day: 'Wednesday', name: 'Run-walk', mins: 24, unit: 'mins run-walk',
            what: '5-min warm-up walk → 8 × 1 min run + 2 min walk → 5-min cool-down walk',
            note: 'If Monday felt like a personal attack, take the running bits a little slower today. Same workout.' }
          // MISSING: the third session of the week (page 17 of the book).
        ],
        test: []   // MISSING: the Start 1 Base Test steps (the "how long can you run" version).
      },
      going: {
        no: '02', start: 'Start 2', name: 'Getting going', minutes: 65,
        now: 'You can run for 15 to 20 minutes, but you’re inconsistent, still finding running hard or struggling to increase your distance.',
        title: '', focus: '',
        sessions: [],   // MISSING: Start 2, week 1.
        test: TEST_23
      },
      engine: {
        no: '03', start: 'Start 3', name: 'Build the engine', minutes: 145,
        now: 'You’re already running for 30 minutes, three times a week, but want to get more out of your easy running.',
        title: '', focus: '',
        sessions: [],   // MISSING: Start 3, week 1.
        test: TEST_23
      }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.BB_FREE_WEEK = D;
})(this);
