// Cover art for events. Events have no photos, so each card gets a generated
// cover picked from what kind of university event it is. The kind comes from
// the title (e.g. "NASCON Hackathon" -> hackathon) and falls back to the
// event's category.

export const EVENT_KINDS = {
  hackathon: { label: 'Hackathon', icon: 'code', colours: ['#8b7cff', '#3b2a9e'], glow: '#22d3ee' },
  speed: { label: 'Speed Programming', icon: 'bolt', colours: ['#22d3ee', '#0e4f7a'], glow: '#a3e635' },
  coding: { label: 'Competitive Coding', icon: 'code', colours: ['#5b8cff', '#1e2a78'], glow: '#22d3ee' },
  ai: { label: 'AI / ML', icon: 'activity', colours: ['#c084fc', '#4c1d95'], glow: '#f472b6' },
  web: { label: 'Web & App Dev', icon: 'grid', colours: ['#2dd4bf', '#134e4a'], glow: '#8b7cff' },
  robotics: { label: 'Robotics', icon: 'settings', colours: ['#fb923c', '#7c2d12'], glow: '#fbbf24' },
  gaming: { label: 'Gaming', icon: 'star', colours: ['#f472b6', '#701a75'], glow: '#8b7cff' },
  quiz: { label: 'Quiz & Debate', icon: 'chat', colours: ['#fbbf24', '#78350f'], glow: '#f472b6' },
  business: { label: 'Business', icon: 'chart', colours: ['#a3e635', '#365314'], glow: '#22d3ee' },
  general: { label: 'Campus Event', icon: 'calendar', colours: ['#94a3b8', '#1e293b'], glow: '#8b7cff' },
};

const RULES = [
  [/hack/i, 'hackathon'],
  [/speed|fastest|rapid/i, 'speed'],
  [/code|coding|programm|icpc|algorithm|cp\b/i, 'coding'],
  [/\bai\b|ml\b|machine learning|data science|deep learning/i, 'ai'],
  [/web|app dev|frontend|ui\/ux|design/i, 'web'],
  [/robo|drone|line follow|electronic/i, 'robotics'],
  [/valorant|fifa|tekken|pubg|e-?sports?|gaming|game/i, 'gaming'],
  [/quiz|debate|mun|spelling|trivia/i, 'quiz'],
  [/business|case|startup|pitch|marketing/i, 'business'],
];

const BY_CATEGORY = { tech: 'coding', gaming: 'gaming', business: 'business', general: 'general' };

export function eventKind(event) {
  const title = event?.title ?? '';
  const hit = RULES.find(([pattern]) => pattern.test(title));
  if (hit) return hit[1];
  return BY_CATEGORY[event?.category] ?? 'general';
}

export function eventArt(event) {
  const kind = eventKind(event);
  return { kind, ...EVENT_KINDS[kind] };
}

// The browse page's category tiles: the server's four categories, shown with
// the kinds of university events each one covers.
export const CATEGORY_TILES = [
  { value: '', label: 'All events', hint: 'Every event on Eventide', kind: 'general' },
  { value: 'tech', label: 'Tech & Coding', hint: 'Hackathons, speed programming, AI', kind: 'hackathon' },
  { value: 'gaming', label: 'Gaming', hint: 'Valorant, FIFA, Tekken', kind: 'gaming' },
  { value: 'business', label: 'Business', hint: 'Case studies and pitches', kind: 'business' },
  { value: 'general', label: 'General', hint: 'Quiz, debate and more', kind: 'quiz' },
];
