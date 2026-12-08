// Builds the right Registration subclass, from a request or from a stored row,
// so no other code checks which kind it has (SDS 3.4).
const IndividualRegistration = require('./IndividualRegistration');
const TeamRegistration = require('./TeamRegistration');
const Team = require('./Team');

class RegistrationFactory {
  // A new entry: the leader (or the participant) plus any members.
  static create({ event, leader, teamName = null, members = [] }) {
    const eventSummary = RegistrationFactory.#eventSummary(event);
    if (event.type === 'team' || teamName !== null) {
      const team = new Team({ name: teamName ?? '', leaderId: leader.id, members: [leader, ...members] });
      return new TeamRegistration({ event: eventSummary, team });
    }
    return new IndividualRegistration({ event: eventSummary, participant: leader });
  }

  // row: registrations row with event_* columns; members: [{ id, fullName, email, isLeader }]
  static fromRow(row, members) {
    const common = {
      id: row.registration_id,
      status: row.status,
      holdExpiresAt: row.hold_expires_at,
      createdAt: row.created_at,
      cancelledAt: row.cancelled_at,
      event: {
        id: row.event_id,
        title: row.event_title,
        type: row.event_type,
        status: row.event_status,
        fee: Number(row.event_fee),
        startsAt: row.event_starts_at,
        endsAt: row.event_ends_at,
      },
    };
    if (row.team_id) {
      const leader = members.find((m) => m.isLeader);
      const team = new Team({ id: row.team_id, name: row.team_name, leaderId: leader?.id ?? null, members });
      return new TeamRegistration({ ...common, team });
    }
    return new IndividualRegistration({ ...common, participant: members[0] });
  }

  static #eventSummary(event) {
    const json = event.toSummaryJSON();
    return { id: json.id, title: json.title, type: json.type, status: json.status, fee: json.fee, startsAt: json.startsAt, endsAt: json.endsAt };
  }
}

module.exports = RegistrationFactory;
