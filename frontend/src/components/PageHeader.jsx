/** Page heading, also used as the browser tab title. */
export default function PageHeader({ title, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <title>{`${title} · Download Manager`}</title>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}
