export default function RootLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Chargement de la page"
      className="min-h-dvh bg-[#0F3122] text-[#F2EFE8]"
    >
      <div className="border-b border-[#C7A243]/25 bg-[#0B1410] px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="h-9 w-28 animate-pulse rounded-md bg-[#131E19]" />
          <div className="flex gap-2">
            <div className="h-8 w-20 animate-pulse rounded-md bg-[#131E19]" />
            <div className="h-8 w-24 animate-pulse rounded-md bg-[#131E19]" />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-4 py-10 space-y-8">
        <div className="space-y-3">
          <div className="h-4 w-44 animate-pulse rounded bg-[#143D2B]" />
          <div className="h-10 w-2/3 animate-pulse rounded bg-[#143D2B]" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-[#143D2B]" />
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-5 h-56 animate-pulse rounded-lg border border-[#C7A243]/25 bg-[#131E19]" />
          <div className="md:col-span-7 h-56 animate-pulse rounded-lg border border-[#F2EFE8]/10 bg-[#143D2B]" />
        </div>
      </main>
    </div>
  );
}
