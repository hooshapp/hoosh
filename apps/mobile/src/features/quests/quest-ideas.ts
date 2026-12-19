// Short offline alternatives for the same activity when the daily AI pack repeats.
// Pair each subject with each exercise, changing both between adjacent ideas.
const exercises: Record<string, [subjects: string[], prompts: string[]]> = {
  reading: [
    ['the opening paragraph', 'a page you marked', 'the last passage you read', 'the next paragraph', 'a paragraph that surprised you'],
    ['Read _ aloud', 'Summarize _ from memory', 'Pick a line from _ to share', 'Write a question about _', 'Find a vivid detail in _'],
  ],
  gym: [
    ['your warm-up', 'a short workout', 'your cooldown', 'a stretching break', 'your next gym session'],
    ['Plan the first move of _', 'Try the first minute of _ at an easy pace', 'Set out what you need for _', 'Try a no-equipment version of _', 'Pick a song for _'],
  ],
  walking: [
    ['colors', 'sounds', 'patterns', 'signs of the season', 'shapes'],
    ['Take a walk and notice three _', 'Notice familiar _ on a short walk', 'Take a lap and compare the _ along the way', 'Walk a new route and notice the _', 'After a short walk, describe the _ you noticed'],
  ],
  arts_and_crafts: [
    ['a cup', 'a leaf', 'your hand', 'a favorite place', 'a window'],
    ['Draw _ from memory', 'Sketch _ without lifting your pencil', 'Draw _ using only circles and lines', 'Make a two-color study of _', 'Design a tiny postcard featuring _'],
  ],
  music: [
    ['a favorite chorus', 'a melody you know', 'a song intro', 'a childhood tune', 'a familiar verse'],
    ['Hum _ at half speed', 'Tap out the beat of _', 'Make up a new ending for _', 'Sing _ softly from memory', 'Try _ in a different rhythm'],
  ],
  cooking: [
    ['a quick breakfast', 'a snack', 'a simple lunch', 'a side dish', 'a favorite dinner'],
    ['List what you have for _', 'Pick three ingredients for _', 'Write the first steps for _', 'Plan a new twist on _', 'Sketch a shopping list for _'],
  ],
  general: [
    ['your desk', 'a shelf', 'your backpack', 'a drawer', 'your workspace'],
    ['Put away one thing from _', 'Sketch _ from memory', 'Sort three items from _', 'Make space for something new in _', 'Find something in _ you haven’t used lately'],
  ],
};

export function extraQuestIdeas(goal: string, custom?: string): string[] {
  if (goal === 'general' && custom) {
    // Keep private interests on device and put the action first for long labels.
    return [
      'Set a small milestone for', 'List three things to try for', 'Remove one obstacle to',
      'Make a practice plan for', 'Sketch a new approach to', 'Pick a place to focus on',
      'Write down what got you interested in', 'Set a reminder to revisit', 'Try a new technique for',
      'Make a checklist for', 'Find a way to simplify', 'Describe your ideal result for',
      'List the supplies you need for', 'Write a question about', 'Choose a practice partner for',
      'Record your latest progress on', 'Choose a skill to improve for', 'Draft a weekly routine for',
      'Think of a free way to practice', 'Plan a weekend project for', 'Write a tip for a beginner in',
      'Choose a way to track progress on', 'Recall a recent win with', 'Try a playful variation of',
      'Set aside a distraction-free space for',
    ].map(action => `${action} ${custom}`);
  }
  const [subjects, prompts] = exercises[goal] ?? exercises.general;
  return prompts.flatMap((_, round) => subjects.map((subject, index) =>
    prompts[(round + index) % prompts.length].replace('_', subject)));
}
