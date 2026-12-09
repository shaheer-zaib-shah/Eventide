import { describe, expect, test } from 'vitest';
import { eventArt, eventKind, EVENT_KINDS, CATEGORY_TILES } from './eventArt';

describe('event cover art', () => {
  test.each([
    ['NASCON Hackathon 2026', 'tech', 'hackathon'],
    ['Speed Programming', 'tech', 'speed'],
    ['Competitive Coding Round', 'tech', 'coding'],
    ['AI/ML Challenge', 'tech', 'ai'],
    ['Web Dev Sprint', 'tech', 'web'],
    ['Robo Wars', 'tech', 'robotics'],
    ['Valorant Cup', 'gaming', 'gaming'],
    ['Tech Quiz', 'general', 'quiz'],
    ['Business Case Competition', 'business', 'business'],
  ])('%s is a %s event shown as %s', (title, category, kind) => {
    expect(eventKind({ title, category })).toBe(kind);
  });

  test('a title with no keyword falls back to the category', () => {
    expect(eventKind({ title: 'Opening Ceremony', category: 'general' })).toBe('general');
    expect(eventKind({ title: 'Mystery Contest', category: 'tech' })).toBe('coding');
    expect(eventKind({ title: 'Mystery Contest', category: 'unknown' })).toBe('general');
  });

  test('art carries the label, icon and two colours of its kind', () => {
    const art = eventArt({ title: 'Speed Programming', category: 'tech' });
    expect(art.label).toBe('Speed Programming');
    expect(art.icon).toBe('bolt');
    expect(art.colours).toHaveLength(2);
  });

  test('every category tile points at a known kind', () => {
    for (const tile of CATEGORY_TILES) expect(EVENT_KINDS[tile.kind]).toBeDefined();
  });
});
