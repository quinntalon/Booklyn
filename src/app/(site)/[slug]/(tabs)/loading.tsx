export default function TabsLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading"
      className="animate-screen px-5 pb-32 pt-[calc(20px+env(safe-area-inset-top))]"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2.5">
          <div className="animate-pulse-soft h-3 w-16 rounded-full bg-panel-strong" />
          <div className="animate-pulse-soft h-7 w-44 rounded-full bg-panel-strong" />
          <div className="animate-pulse-soft h-3.5 w-32 rounded-full bg-panel" />
        </div>
        <div className="animate-pulse-soft size-10 flex-none rounded-full bg-panel-strong" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="surface-card p-4">
            <div className="animate-pulse-soft h-3 w-14 rounded-full bg-panel-strong" />
            <div className="animate-pulse-soft mt-3 h-5 w-20 rounded-full bg-panel-strong" />
            <div className="animate-pulse-soft mt-2 h-3 w-24 rounded-full bg-panel" />
          </div>
        ))}
      </div>

      <div className="surface-card mt-5 p-4">
        <div className="animate-pulse-soft h-3 w-20 rounded-full bg-panel-strong" />
        <div className="animate-pulse-soft mt-3 h-4 w-full rounded-full bg-panel" />
        <div className="animate-pulse-soft mt-2 h-4 w-2/3 rounded-full bg-panel" />
      </div>
    </main>
  );
}
