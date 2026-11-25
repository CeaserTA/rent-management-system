'use client';
import { useEffect } from 'react';
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error.message);
  }, [error]);
  return (
    <main className="standalone">
      <h1>This view could not be loaded</h1>
      <p>Your saved preview changes are still in this browser.</p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
      <a href="/dashboard">Return to dashboard</a>
    </main>
  );
}
