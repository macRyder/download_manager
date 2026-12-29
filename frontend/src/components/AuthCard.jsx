/** The centred card used while signed out. */
export default function AuthCard({ children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-border bg-surface p-8 text-center">
        <h1 className="text-2xl font-semibold">Download Manager</h1>
        {children}
      </div>
    </main>
  );
}
