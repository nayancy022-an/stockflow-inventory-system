import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center px-5 py-12">
      <section className="sf-panel w-full max-w-lg p-8 text-center sm:p-10" aria-labelledby="not-found-title">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#52745b]">
          Page not found
        </p>
        <h1 id="not-found-title" className="mt-3 text-3xl font-bold text-[#294b38]">
          We could not find that page
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#596653]">
          The address may be incorrect, or the page may have moved.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/" className="sf-button-primary">
            Go to overview
          </Link>
          <Link to="/login" className="sf-button-secondary">
            Sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
