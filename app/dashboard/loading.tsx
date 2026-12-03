export default function Loading() {
  return (
    <main aria-busy="true">
      <output className="mb-6 block text-sm text-gray-600 dark:text-gray-300">Laddar sidan…</output>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="h-7 w-1/3 rounded-md bg-gray-200 dark:bg-gray-700" />
        <div className="h-11 rounded-lg bg-gray-200 dark:bg-gray-700" />
        <div className="h-64 rounded-lg bg-gray-100 dark:bg-gray-700" />
      </div>
    </main>
  );
}
