export function AppFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="stage-backdrop">
      <div className="app-column">{children}</div>
    </div>
  );
}
