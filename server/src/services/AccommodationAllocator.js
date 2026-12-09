// FR-ACC-03 (SDS 3.5): picks a room for a paid request. Keeps rooms of the
// requested type and the guest's gender with a free place on every night,
// then takes the fullest one that still fits, so rooms fill up one at a time
// and whole rooms stay free for later guests. Ties go to the lower room name.
class AccommodationAllocator {
  /**
   * @param {import('../models/accommodation/Room')[]} rooms with their nightly guests loaded
   * @param {{ type: string, gender: string, nights: string[] }} stay
   * @returns {import('../models/accommodation/Room') | null}
   */
  pick(rooms, { type, gender, nights }) {
    const fitting = rooms.filter((room) => room.fits({ type, gender }, nights));
    if (!fitting.length) return null;
    return fitting.reduce((best, room) => {
      const diff = room.load(nights) - best.load(nights);
      if (diff !== 0) return diff > 0 ? room : best;
      return room.name.localeCompare(best.name, 'en', { numeric: true }) < 0 ? room : best;
    });
  }
}

module.exports = AccommodationAllocator;
