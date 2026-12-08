// Routes of the app. Each page sits inside its own ErrorBoundary so one broken
// page never blanks the whole app. Layout (top bar, side menu) is added once the
// UI design is chosen.
import { Route, Routes } from 'react-router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StatusPage } from './pages/StatusPage';
import { NotFoundPage } from './pages/NotFoundPage';

function page(element) {
  return <ErrorBoundary>{element}</ErrorBoundary>;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={page(<StatusPage />)} />
      <Route path="*" element={page(<NotFoundPage />)} />
    </Routes>
  );
}
