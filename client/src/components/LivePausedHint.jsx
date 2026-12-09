// "Live updates paused" (FR-LIVE-04): shown while any live connection on the
// page has failed 3 times in a row; it disappears once one reconnects.
import { useLivePaused } from '../live/useLive';

export function LivePausedHint() {
  const paused = useLivePaused();
  if (!paused) return null;
  return (
    <div role="status" className="alert alert-warn live-paused">
      <strong>Live updates paused.</strong> We lost the connection, so this page refreshes every 15 seconds while we keep trying.
    </div>
  );
}
