// Week 1 of The Base Builder Bible, as given away at /base-builder/free-week.
// One list, read by the thank-you page (window.BB_FREE_WEEK) and by the
// email (netlify/functions/free-week.js). Every word here is from the book:
// do not write a session in from memory. House rule: no em dashes.
//
// Filled in from Ben's Base-Builder-Week-1.pdf (16 Dec 2026), which is also the
// download (pdf). Set ready to false to close the sign-up.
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
    ready: true,
    pdf: '/assets/free/Base-Builder-Week-1.pdf',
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
            note: 'If Monday felt like a personal attack, take the running bits a little slower today. Same workout.' },
          { day: 'Friday', tag: 'Optional', name: 'Walk', mins: 30, unit: 'min walk',
            what: 'Optional: 30-min walk',
            note: 'A comfortable walk. It all adds up to more time on your feet.' },
          { day: 'Saturday', name: 'Run-walk', mins: 30, unit: 'mins run-walk',
            what: '5-min warm-up walk → 10 × 1 min run + 2 min walk → 5-min cool-down walk',
            note: 'Two extra rounds today. Your first long session, and I want you finishing with a little energy to spare.' }
        ],
        testSteps: false,
        test: [
          'Yours is even simpler. Before your first session, walk for five minutes, then see how long you can run continuously while still talking comfortably. Stop the test when talking becomes difficult. Write down the time, even if it’s 45 seconds.',
          'The Week 8 goal is a comfortable 20-minute run. Use the same talk-test standard when you repeat it. If you need to stop before 20 minutes, record where you got to. That’s useful information, not a failed audition for being a runner.'
        ]
      },
      going: {
        no: '02', start: 'Start 2', name: 'Getting going', minutes: 65,
        now: 'You can run for 15 to 20 minutes, but you’re inconsistent, still finding running hard or struggling to increase your distance.',
        title: 'Set your benchmark',
        focus: 'Do your Base Test, then get acquainted with the uncomfortable business of running comfortably.',
        sessions: [
          { day: 'Monday', tag: 'Base Test', name: 'Base Test', mins: 20, unit: 'min test',
            what: 'Base Test: 10-min brisk walk → 20 min run at top of Zone 2 → 5-min cool-down walk',
            note: 'Find a flat route, hold your target heart rate steady and save your average pace and heart rate. This is your starting number, not a judgement.' },
          { day: 'Wednesday', name: 'Easy run', mins: 20, unit: 'mins easy',
            what: '5-min warm-up walk → 20 min easy run → 5-min cool-down walk',
            note: 'Easier than Monday. Aim for the middle of Zone 2 and full sentences.' },
          { day: 'Friday', name: 'Rest', mins: '', unit: '',
            what: 'Three runs this week. Enjoy the day off.', note: '' },
          { day: 'Saturday', name: 'Long run', mins: 25, unit: 'mins easy',
            what: '5-min warm-up walk → 25 min easy run → 5-min cool-down walk',
            note: 'First long run. Hold back in the first five minutes so you still feel good in the last five.' }
        ],
        testSteps: true, test: TEST_23
      },
      engine: {
        no: '03', start: 'Start 3', name: 'Build the engine', minutes: 145,
        now: 'You’re already running for 30 minutes, three times a week, but want to get more out of your easy running.',
        title: 'Set your benchmark',
        focus: 'Get your Base Test done and establish an honest easy effort for the rest of the block.',
        sessions: [
          { day: 'Monday', tag: 'Base Test', name: 'Base Test', mins: 30, unit: 'min test',
            what: 'Base Test: 10-min easy jog → 30 min run at top of Zone 2 → 5-min cool-down walk',
            note: 'Flat route, steady target heart rate, average pace and heart rate written down. Don’t turn the test into a time trial.' },
          { day: 'Tuesday', tag: 'Optional', name: 'Easy run', mins: 25, unit: 'mins easy',
            what: 'Optional: 5-min warm-up jog → 25 min easy run → 5-min cool-down walk',
            note: 'Optional means optional. Only head out if you’re feeling fresh and keep it very easy.' },
          { day: 'Wednesday', name: 'Easy run', mins: 35, unit: 'mins easy',
            what: '5-min warm-up jog → 35 min easy run → 5-min cool-down walk',
            note: 'Middle of Zone 2. If you hit your ceiling, ease off or walk. Your watch is not insulting you.' },
          { day: 'Friday', name: 'Easy + strides', mins: 30, unit: 'mins + strides',
            what: '5-min warm-up jog → 30 min easy run → 4 × 20s strides → 5-min cool-down walk',
            note: 'Easy run, then some quick, relaxed strides. Walk back between each.' },
          { day: 'Saturday', name: 'Long run', mins: 50, unit: 'mins easy',
            what: '5-min warm-up jog → 50 min easy run → 5-min cool-down walk',
            note: 'First long run. Start a little slower than you think you need to and keep the effort steady.' }
        ],
        testSteps: true, test: TEST_23
      }
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.BB_FREE_WEEK = D;
})(this);
