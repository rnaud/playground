// A villager's day as a list of { from, place, action, mood, thought, prop }: from is the hour it starts, and it lasts
// until the next one starts. Two kinds of day are made here, both plain code with no model in it:
//   tradeDay     the day an islander lives when nobody is watching: their own trade from coast.js, shuffled by the day
//                number, so it is the same every time for the same day and different from one day to the next
//   tidyDayPlan  the clean-up of the one request that plans everyone's day at dawn (planner.plan), which may wander
// Both end the same way: home at eight in the evening, asleep from ten (life.js keeps the clock and the bedtime).
import { PLACES, VILLAGERS } from './coast.js';
import { MOODS, tidyAction, placeFor } from './planner.js';
import { tidyProp } from './props.js';

export const DAY_START = 6, HOME_AT = 20;
const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rng = (seed) => { let x = (seed >>> 0) || 1; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; };
/** The prop an action's own words name, or '': "kneads dough" gives sacks, "chops wood" a wood pile. A line or a light names nothing here (not a washing line, not a lamp post). */
export const propOf = (action) => tidyProp(String(action || '').replace(/\b(line|lines|lights?)\b/g, ' '));
/** "sweeps the floor" → "sweep the floor": the action as something to do. */
export function bare(action) {
  const [verb, ...rest] = String(action || '').split(' '), v = /ies$/.test(verb) ? verb.slice(0, -3) + 'y' : /(sh|ch|x|ss|z|o)es$/.test(verb) ? verb.slice(0, -2) : /s$/.test(verb) && !/ss$/.test(verb) ? verb.slice(0, -1) : verb;
  return [v, ...rest].join(' ');
}
// What is on their mind as they set off, when no model has said: plain, about the work, now and then the dream.
const THOUGHTS = [(b) => `Time to ${b}.`, (b) => `I had better ${b} while the light is good.`, (b) => `Nobody else will ${b} if I don't.`, (b) => `First I ${b}, then a rest.`, (b, v) => `One day ${v.dream.replace(/^to /, 'I will ')}. Today I ${b}.`, (b) => `A good hour to ${b}.`, (b) => `Let me ${b}, nice and steady.`];
const DAY_MOODS = ['neutral', 'neutral', 'happy', 'happy', 'curious', 'proud'];
const HOME = [['sits down', 'Home at last. My feet are tired.'], ['stretches both arms', 'A long day. Time to rest.'], ['stirs a pot', 'Something warm before bed.']];
/** What one islander does on a given day when no language model is asked: their trade, shuffled by the day, an hour or two at each thing, then home. */
export function tradeDay(v, day = 1) {
  const r = rng(hashOf(`${v.id}/${day}`)), trade = (v.trade || []).slice(), out = [];
  for (let k = trade.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [trade[k], trade[j]] = [trade[j], trade[k]]; }
  let from = DAY_START, k = 0;
  while (from < HOME_AT - 0.5 && trade.length) {
    const [action, place] = trade[k++ % trade.length]; if (trade.length > 1 && out.length && out[out.length - 1].action === action) continue;
    out.push({ from, place, action, mood: DAY_MOODS[Math.floor(r() * DAY_MOODS.length)], thought: THOUGHTS[Math.floor(r() * THOUGHTS.length)](bare(action), v), prop: propOf(action) });
    from = Math.min(HOME_AT, from + 1 + Math.round(r() * 6) / 4); // an hour to two and a half
  }
  const [action, thought] = HOME[Math.floor(r() * HOME.length)];
  out.push({ from: HOME_AT, place: 'home', action, mood: 'sleepy', thought, prop: '' });
  return out;
}
// Actions that are not a body doing something, or two things at once: a mime cannot act them out, and the motion model cannot either.
const VAGUE = /^(knows?|thinks?|hopes?|wants?|feels?|is|are|starts?|begins?|prepar\w+|explor\w+|observ\w+|adjusts?|gestures?|walks?|strides?|steps?|knocks?|goes|heads?|returns?)\b/;
/** The day plan from the model made safe to act on: for each islander whose plan can be used, their entries in order from six in the morning, each at a real place, with a short plain action, a mood the face can show and a prop texgen can build (or ''), ending at home at eight. An islander whose plan is too thin to use is left out (they keep their trade day). */
export function tidyDayPlan(raw, villagers = VILLAGERS, dayNo = 1) {
  const out = {};
  for (const v of villagers) {
    const list = raw?.[v.name] ?? raw?.[v.id] ?? raw?.[v.name.toLowerCase()]; if (!Array.isArray(list)) continue;
    const entries = [];
    for (const e of list) {
      const action = tidyAction(e?.action), from = Math.round(Math.max(DAY_START, Math.min(HOME_AT, +e?.from)) * 4) / 4;
      if (!Number.isFinite(from) || !/^[a-z]{3,} [a-z]/.test(action) || VAGUE.test(action) || / and /.test(action)) continue;
      const place = from >= HOME_AT ? 'home' : placeFor(action, v) || (PLACES[e.place] ? e.place : null); if (!place) continue;
      entries.push({ from, place, action, mood: MOODS.includes(e.mood) ? e.mood : 'neutral', thought: String(e.thought || '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, 110), prop: propOf(e.prop) || propOf(action) });
    }
    entries.sort((a, b) => a.from - b.from);
    const day = [];
    for (const e of entries) { const last = day[day.length - 1]; if (last && (e.from - last.from < 0.5 || e.action === last.action)) continue; day.push(e); } // two at the same hour, or the same thing twice running: the first stands
    if (day.filter((e) => e.from < HOME_AT).length < 2) continue;
    day[0].from = DAY_START; // the morning is covered from the start
    const trade = tradeDay(v, dayNo); // a step the model left more than three hours long has the islander's own trade in the middle of it
    for (let i = 0; i < day.length; i++) { const a = day[i], end = day[i + 1]?.from ?? HOME_AT; if (end - a.from <= 3) continue;
      const fill = trade.filter((t) => t.place !== 'home' && t.from >= a.from + 1.5 && t.from <= end - 1 && t.action !== a.action && t.action !== day[i + 1]?.action && !day.some((d) => d.action === t.action)).map((t) => ({ ...t, trade: true }));
      if (fill.length) { day.splice(i + 1, 0, ...fill); i += fill.length; } }
    if (day[day.length - 1].from < HOME_AT) day.push({ from: HOME_AT, place: 'home', action: 'sits down', mood: 'sleepy', thought: 'Home again, and glad of it.', prop: '' });
    out[v.id] = day.slice(0, 12);
  }
  return out;
}
/** Which entry of a day is on at an hour, and when it ends: { entry, index, until }. */
export function entryAt(day, hour) {
  let k = 0; for (let i = 0; i < day.length; i++) if (day[i].from <= hour) k = i;
  return { entry: day[k], index: k, until: day[k + 1]?.from ?? 24 };
}
