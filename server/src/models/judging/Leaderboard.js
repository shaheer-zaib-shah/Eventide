// A round's standings (FR-JDG-04, BR-14). Groups the judges' weighted totals
// per entry in a Map, averages them, sorts highest first and gives competition
// ranks in one pass: equal scores share a rank and the next rank skips (1, 1, 3).
// Entries nobody has scored yet are listed after the ranked ones, unranked.

const round2 = (n) => Math.round(n * 100) / 100;

class Leaderboard {
  #rows;

  constructor(rows) {
    this.#rows = rows;
  }

  /**
   * @param {{ registrationId: number, total: number }[]} totals one per complete judge sheet
   * @param {{ registrationId: number, name: string, kind: string }[]} entries confirmed entries of the event
   */
  static compute(totals, entries) {
    const byEntry = new Map(); // registrationId -> number[]
    for (const t of totals) {
      if (!byEntry.has(t.registrationId)) byEntry.set(t.registrationId, []);
      byEntry.get(t.registrationId).push(Number(t.total));
    }

    const scored = [];
    const unscored = [];
    for (const entry of entries) {
      const list = byEntry.get(entry.registrationId);
      if (list?.length) {
        const average = list.reduce((a, b) => a + b, 0) / list.length;
        scored.push({ ...entry, score: round2(average), judgesScored: list.length });
      } else {
        unscored.push({ ...entry, score: null, judgesScored: 0, rank: null });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    let rank = 0;
    scored.forEach((row, index) => {
      if (index === 0 || row.score !== scored[index - 1].score) rank = index + 1;
      row.rank = rank;
    });
    unscored.sort((a, b) => a.name.localeCompare(b.name));
    return new Leaderboard([...scored, ...unscored]);
  }

  get rows() {
    return this.#rows.map((r) => ({ ...r }));
  }

  rankedCount() {
    return this.#rows.filter((r) => r.rank !== null).length;
  }

  rowFor(registrationId) {
    const row = this.#rows.find((r) => r.registrationId === registrationId);
    return row ? { ...row } : null;
  }

  // FR-JDG-05: places 1..3 of the final round (ties share a place).
  winners() {
    return this.#rows.filter((r) => r.rank !== null && r.rank <= 3).map((r) => ({ registrationId: r.registrationId, place: r.rank, score: r.score }));
  }

  toJSON() {
    return this.#rows.map(({ registrationId, name, kind, score, judgesScored, rank }) => ({ registrationId, name, kind, score, judgesScored, rank }));
  }
}

module.exports = Leaderboard;
