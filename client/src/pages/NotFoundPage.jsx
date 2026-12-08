import { Link } from 'react-router';

export function NotFoundPage({ loggedIn = false }) {
  const body = (
    <>
      <h1>Page not found</h1>
      <p className="page-sub">
        {loggedIn
          ? 'This page does not exist, or it arrives in a later part of Eventide.'
          : 'The page you asked for does not exist.'}
      </p>
      <p>
        <Link to="/">Go to the start page</Link>
      </p>
    </>
  );
  if (loggedIn) return body;
  return (
    <main className="content" style={{ maxWidth: 720 }}>
      {body}
    </main>
  );
}
