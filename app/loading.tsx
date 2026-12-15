export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-5" aria-busy="true" aria-label="Loading page">
      <div className="h-8 w-56 animate-pulse rounded-xl bg-white/10" />
      <div className="mt-3 h-4 w-80 max-w-full animate-pulse rounded-lg bg-white/5" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card h-48 animate-pulse bg-white/[0.03]" />
        ))}
      </div>
    </div>
  );
}
