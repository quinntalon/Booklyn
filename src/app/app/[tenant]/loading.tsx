export default function AdminLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading"
      className="animate-screen px-5 pb-32 pt-[calc(18px+env(safe-area-inset-top))]"
    >
      <div className="space-y-2">
        <div className="animate-pulse-soft h-3 w-20 rounded-full bg-panel-strong" />
        <div className="animate-pulse-soft h-7 w-40 rounded-full bg-panel-strong" />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="surface-card p-4">
            <div className="animate-pulse-soft h-3 w-14 rounded-full bg-panel-strong" />
            <div className="animate-pulse-soft mt-3 h-5 w-20 rounded-full bg-panel-strong" />
            <div className="animate-pulse-soft mt-2 h-3 w-24 rounded-full bg-panel" />
          </div>
        ))}
      </div>

      <div className="surface-card mt-5 divide-y divide-line p-0">
        {[0, 1, 2].map((item) => (
          <div key={item} className="flex items-center gap-3 p-4">
            <div className="animate-pulse-soft size-10 flex-none rounded-full bg-panel-strong" />
            <div className="flex-1 space-y-2">
              <div className="animate-pulse-soft h-3.5 w-28 rounded-full bg-panel-strong" />
              <div className="animate-pulse-soft h-3 w-40 rounded-full bg-panel" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
