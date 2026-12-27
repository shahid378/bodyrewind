// Recorded on the watch, but the engine did the work.
const NOT_WORKOUTS = /motor|driving|flying|hang.glid|sky.div|atv|snowmobil|boating/i;
export const isTraining = (type) => !NOT_WORKOUTS.test(type);

const SPORTS = [
  ['Gym', /strength|gym|fitness_equipment|weight/],
  ['Running', /run/],
  ['Cycling', /cycl|bik|ride|bmx/],
  ['Swimming', /swim/],
  ['Walking and hiking', /walk|hik|rucking|mountaineer/],
  ['Cardio and HIIT', /cardio|hiit|elliptical|stair|jump_rope|row/],
  ['Yoga and Pilates', /yoga|pilates|stretch|mobility/],
];
export const sportOf = (type) => SPORTS.find(([, re]) => re.test(type))?.[0] ?? 'Other sports';
