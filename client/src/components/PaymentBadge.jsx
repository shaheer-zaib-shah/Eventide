import { PAYMENT_STATUS } from '../lib/paymentFormat';

export function PaymentBadge({ status }) {
  return <span className={`badge badge-pay-${status}`}>{PAYMENT_STATUS[status] ?? status}</span>;
}
