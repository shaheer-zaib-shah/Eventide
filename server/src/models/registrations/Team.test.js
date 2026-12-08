// Registration model tests (Module 3), beside the file they test.

const Team = require('./Team');

const person = (id, fullName = `Person ${id}`) => ({ id, fullName, email: `p${id}@test.pk` });

describe('Team', () => {
  test('size, members and the leader flag', () => {
    const t = new Team({ name: '  Byte Me ', leaderId: 1, members: [person(1), person(2)] });
    expect(t.name).toBe('Byte Me');
    expect(t.size()).toBe(2);
    expect(t.hasMember(2)).toBe(true);
    expect(t.hasMember(3)).toBe(false);
    expect(t.members().map((m) => m.isLeader)).toEqual([true, false]);
  });
});

