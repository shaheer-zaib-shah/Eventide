// S9 Create event (FR-EV-01..04): saved as a draft with a first round "Main".
import { useNavigate } from 'react-router';
import { eventsApi } from '../api/eventsApi';
import { BackLink } from '../components/eventUi';
import { EventForm } from '../components/EventForm';

export function CreateEventPage() {
  const navigate = useNavigate();
  return (
    <>
      <BackLink to="/organizer/events">My events</BackLink>
      <div className="page-head">
        <div>
          <h1>Create event</h1>
          <p className="page-sub">
            It is saved as a draft with one round, &ldquo;Main&rdquo;, in the venue and time below. Add more rounds afterwards.
          </p>
        </div>
      </div>
      <EventForm
        save={(body) => eventsApi.create(body)}
        onSaved={(event) => navigate(`/organizer/events/${event.id}`, { state: { notice: 'Event saved as a draft.' } })}
      />
    </>
  );
}
