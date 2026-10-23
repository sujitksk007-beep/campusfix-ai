"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="container" role="alert"><h1>We couldn’t load this page</h1><p>Check your connection and try again. Saved reports remain in the database.</p><button className="button primary" onClick={reset}>Try again</button></main>;
}
