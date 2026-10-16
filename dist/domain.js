import {normalizeReferences} from './references.js';
export const KEY = 'atelier.v1';
export function validDate(value) {
  if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T12:00:00');
  return !Number.isNaN(d.getTime()) && dateKey(d)===value;
}
export function dateKey(value = new Date()) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
// Empty goal/cue values display localized suggestions without storing translated copy.
export function defaults() {
  return { version: 1, goal: '', track: 'composition', minutes: 15, favorites: [], references: [], sessions: [], routine: {days:[1,3,6], time:'19:00', cue:'', target:3} };
}
export function normalize(value) {
  const d = defaults();
  if (!value || typeof value !== 'object' || value.version !== 1) return d;
  return {...d, references: normalizeReferences(value.references), goal: typeof value.goal === 'string' ? value.goal.slice(0,160) : d.goal,
    track:['composition','values','character'].includes(value.track)?value.track:d.track,
    minutes:[5,15,30].includes(value.minutes)?value.minutes:d.minutes,
    favorites: Array.isArray(value.favorites)?value.favorites.filter(x=>typeof x==='string').slice(0,200):[],
    sessions:Array.isArray(value.sessions)?value.sessions.filter(x=>x && typeof x.id==='string' && /^[a-zA-Z0-9-]+$/.test(x.id) && validDate(x.date) && typeof x.title==='string' && Number.isFinite(x.minutes) && x.minutes>=0 && x.minutes<=1440).map(x=>({id:x.id,date:x.date,title:x.title.slice(0,200),minutes:x.minutes,track:['composition','values','character','free'].includes(x.track)?x.track:'free',note:typeof x.note==='string'?x.note.slice(0,3000):'',next:typeof x.next==='string'?x.next.slice(0,1000):'',image:typeof x.image==='string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x.image)?x.image:'',exercise:typeof x.exercise==='string'?x.exercise.slice(0,100):''})).slice(-200):[],
    routine:{...d.routine,days:Array.isArray(value.routine?.days)?[...new Set(value.routine.days.filter(x=>Number.isInteger(x)&&x>=0&&x<=6))]:d.routine.days,time:/^([01]\d|2[0-3]):[0-5]\d$/.test(value.routine?.time)?value.routine.time:d.routine.time,cue:typeof value.routine?.cue==='string'?value.routine.cue.slice(0,160):d.routine.cue,target:[1,2,3,4,5,6,7].includes(value.routine?.target)?value.routine.target:d.routine.target}
  };
}
export function saveState(storage, state) { storage.setItem(KEY, JSON.stringify(state)); }
export function weekStats(sessions, now = new Date()) {
  const start=new Date(now); start.setHours(0,0,0,0); start.setDate(start.getDate()-((start.getDay()+6)%7));
  const end=new Date(start);end.setDate(end.getDate()+7);
  const inWeek=sessions.filter(s=>s.date>=dateKey(start)&&s.date<dateKey(end));
  return {sessions:inWeek.length,minutes:Math.round(inWeek.reduce((n,s)=>n+s.minutes,0)),days:new Set(inWeek.map(s=>s.date)).size};
}
export function elapsed(active, now = Date.now()) { return Math.max(0,active.elapsed+(active.running?Math.max(0,now-active.resumedAt):0)); }
export function safeUrl(value) { try { const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:null; }catch {return null;} }
