// Routes of the app. Each page sits inside its own ErrorBoundary so one broken
// page never blanks the whole app. Pages after login share AppLayout and are
// guarded by role (the server checks every call again).
import { Navigate, Route, Routes } from 'react-router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RequireAuth } from './components/RequireAuth';
import { AppLayout } from './components/AppLayout';
import { useAuth } from './context/AuthContext';
import { HOME_BY_ROLE } from './api/usersApi';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminSettingsPage } from './pages/AdminSettingsPage';
import { StatusPage } from './pages/StatusPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PublicLayout } from './components/PublicLayout';
import { BrowseEventsPage } from './pages/BrowseEventsPage';
import { EventDetailsPage } from './pages/EventDetailsPage';
import { MyEventsPage } from './pages/MyEventsPage';
import { CreateEventPage } from './pages/CreateEventPage';
import { ManageEventPage } from './pages/ManageEventPage';
import { VenueSchedulePage } from './pages/VenueSchedulePage';
import { AdminVenuesPage } from './pages/AdminVenuesPage';
import { MyRegistrationsPage } from './pages/MyRegistrationsPage';
import { EventRegistrationsPage } from './pages/EventRegistrationsPage';
import { PayPage } from './pages/PayPage';
import { MyPaymentsPage } from './pages/MyPaymentsPage';
import { VerifyPaymentsPage } from './pages/VerifyPaymentsPage';
import { JudgesPage } from './pages/JudgesPage';
import { ScoreTeamsPage } from './pages/ScoreTeamsPage';
import { LeaderboardsPage } from './pages/LeaderboardsPage';
import { ResultsPage } from './pages/ResultsPage';
import { ChatPage } from './pages/ChatPage';
import { SponsorPackagesPage } from './pages/SponsorPackagesPage';
import { MySponsorshipsPage } from './pages/MySponsorshipsPage';
import { PaySponsorshipPage } from './pages/PaySponsorshipPage';
import { OrganizerSponsorsPage } from './pages/OrganizerSponsorsPage';
import { AccommodationPage } from './pages/AccommodationPage';
import { PayStayPage } from './pages/PayStayPage';
import { AdminHostelPage } from './pages/AdminHostelPage';
import { OrganizerGuestsPage } from './pages/OrganizerGuestsPage';
import { ReportsPage } from './pages/ReportsPage';
import { AdminPackagesPage } from './pages/AdminPackagesPage';

function page(element) {
  return <ErrorBoundary>{element}</ErrorBoundary>;
}

function only(roles, element) {
  return page(<RequireAuth roles={roles}>{element}</RequireAuth>);
}

// "/" sends a logged-in user to their home, everyone else to the login page.
function StartRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return <p role="status">Checking your session…</p>;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/login'} replace />;
}

// Unknown address: inside the app frame when logged in, plain otherwise.
function CatchAll() {
  const { status, user } = useAuth();
  if (status === 'loading') return <p role="status">Checking your session…</p>;
  if (!user) return <NotFoundPage />;
  return (
    <AppLayout>
      <NotFoundPage loggedIn />
    </AppLayout>
  );
}

// Pages anyone may open: inside the app frame when logged in, in the public
// frame otherwise.
function OpenPage({ children }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <p role="status">Checking your session…</p>;
  const Frame = user ? AppLayout : PublicLayout;
  return (
    <Frame>
      <ErrorBoundary>{children}</ErrorBoundary>
    </Frame>
  );
}

const ORGANIZERS = ['organizer', 'admin'];
const CHAT_ROLES = ['participant', 'organizer', 'judge', 'admin'];

export function App() {
  return (
    <Routes>
      <Route path="/" element={<StartRedirect />} />
      <Route path="/login" element={page(<LoginPage />)} />
      <Route path="/signup" element={page(<SignupPage />)} />
      <Route path="/status" element={page(<StatusPage />)} />
      <Route
        path="/events"
        element={
          <OpenPage>
            <BrowseEventsPage />
          </OpenPage>
        }
      />
      <Route
        path="/events/:id"
        element={
          <OpenPage>
            <EventDetailsPage />
          </OpenPage>
        }
      />

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        {Object.entries(HOME_BY_ROLE).map(([role, path]) => (
          <Route key={role} path={path} element={only([role], <HomePage />)} />
        ))}
        <Route path="/profile" element={page(<ProfilePage />)} />
        <Route path="/admin/users" element={only(['admin'], <AdminUsersPage />)} />
        <Route path="/admin/settings" element={only(['admin'], <AdminSettingsPage />)} />
        <Route path="/admin/venues" element={only(['admin'], <AdminVenuesPage />)} />
        <Route path="/organizer/events" element={only(ORGANIZERS, <MyEventsPage />)} />
        <Route path="/organizer/events/new" element={only(['organizer'], <CreateEventPage />)} />
        <Route path="/organizer/events/:id" element={only(ORGANIZERS, <ManageEventPage />)} />
        <Route path="/organizer/venues" element={only(ORGANIZERS, <VenueSchedulePage />)} />
        <Route path="/organizer/registrations" element={only(ORGANIZERS, <EventRegistrationsPage />)} />
        <Route path="/participant/registrations" element={only(['participant'], <MyRegistrationsPage />)} />
        <Route path="/payments" element={only(['participant', 'sponsor'], <MyPaymentsPage />)} />
        <Route path="/payments/registrations/:id" element={only(['participant'], <PayPage />)} />
        <Route path="/organizer/payments" element={only(ORGANIZERS, <VerifyPaymentsPage />)} />
        <Route path="/admin/payments" element={only(['admin'], <VerifyPaymentsPage />)} />
        <Route path="/organizer/judges" element={only(ORGANIZERS, <JudgesPage />)} />
        <Route path="/judge/scoring" element={only(['judge'], <ScoreTeamsPage />)} />
        <Route path="/leaderboards" element={page(<LeaderboardsPage />)} />
        <Route path="/participant/registrations/:id/results" element={only(['participant'], <ResultsPage />)} />
        <Route path="/chat" element={only(CHAT_ROLES, <ChatPage />)} />
        <Route path="/chat/:eventId" element={only(CHAT_ROLES, <ChatPage />)} />
        <Route path="/sponsor/packages" element={only(['sponsor'], <SponsorPackagesPage />)} />
        <Route path="/sponsor/deliverables" element={only(['sponsor'], <MySponsorshipsPage />)} />
        <Route path="/payments/sponsorships/:id" element={only(['sponsor'], <PaySponsorshipPage />)} />
        <Route path="/organizer/sponsors" element={only(ORGANIZERS, <OrganizerSponsorsPage />)} />
        <Route path="/participant/accommodation" element={only(['participant'], <AccommodationPage />)} />
        <Route path="/payments/accommodation/:id" element={only(['participant'], <PayStayPage />)} />
        <Route path="/admin/hostel" element={only(['admin'], <AdminHostelPage />)} />
        <Route path="/organizer/accommodation" element={only(['organizer'], <OrganizerGuestsPage />)} />
        <Route path="/reports" element={only(ORGANIZERS, <ReportsPage />)} />
        <Route path="/admin/packages" element={only(['admin'], <AdminPackagesPage />)} />
      </Route>

      <Route path="*" element={<CatchAll />} />
    </Routes>
  );
}
