export default function ProfileLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Chargement du profil"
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

      <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <div className="h-28 animate-pulse rounded-xl border border-[#C7A243]/25 bg-[#131E19]" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-[#F2EFE8]/10 bg-[#131E19]"
            />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-xl border border-[#F2EFE8]/10 bg-[#131E19]" />
      </main>
    </div>
  );
}
