// Builds the right Payment subclass from a stored row (payment_type selects it).
const RegistrationPayment = require('./RegistrationPayment');
const SponsorshipPayment = require('./SponsorshipPayment');
const AccommodationPayment = require('./AccommodationPayment');

class PaymentFactory {
  static fromRow(row) {
    const common = {
      id: row.payment_id,
      payer: { id: row.payer_id, name: row.payer_name, email: row.payer_email },
      amount: row.amount,
      method: row.method,
      transactionRef: row.transaction_ref,
      status: row.status,
      rejectionReason: row.rejection_reason,
      reviewedBy: row.reviewed_by,
      reviewedAt: row.reviewed_at,
      createdAt: row.created_at,
      receipt: row.receipt_name ? { fileName: row.receipt_name, mimeType: row.receipt_type, size: row.receipt_size } : null,
    };
    switch (row.payment_type) {
      case 'registration':
        return new RegistrationPayment({
          ...common,
          registration: {
            id: row.registration_id,
            status: row.registration_status,
            kind: row.team_name ? 'team' : 'individual',
            teamName: row.team_name ?? null,
            eventId: row.event_id,
            eventTitle: row.event_title,
            organizerId: row.organizer_id,
          },
        });
      case 'sponsorship':
        return new SponsorshipPayment({
          ...common,
          sponsorship: {
            id: row.sponsorship_id,
            status: row.sponsorship_status,
            packageName: row.package_name,
            eventId: row.event_id,
            eventTitle: row.event_title,
            organizerId: row.organizer_id,
          },
        });
      case 'accommodation':
        return new AccommodationPayment({
          ...common,
          request: {
            id: row.accommodation_request_id,
            status: row.accommodation_status,
            roomType: row.acc_room_type,
            checkIn: row.acc_check_in,
            checkOut: row.acc_check_out,
            nights: row.acc_nights,
            roomName: row.acc_room_name ?? null,
          },
        });
      default:
        throw new Error(`Unknown payment type "${row.payment_type}"`);
    }
  }
}

module.exports = PaymentFactory;
