// A small LIVE marker beside figures that update by themselves (SDS 6.1).
export function LiveBadge({ status }) {
  if (status !== 'live') return null;
  return (
    <span className="live-badge" title="Updates live">
      LIVE
    </span>
  );
}
