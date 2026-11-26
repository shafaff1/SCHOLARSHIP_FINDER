export function LoadingCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-[#6A7E3F]/18 bg-[#FBF6F6] p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-44 rounded sf-skeleton" />
            <div className="h-5 w-20 rounded-md sf-skeleton" />
          </div>
          <div className="h-3 w-32 rounded sf-skeleton" />
          <div className="h-12 w-full rounded sf-skeleton" />
          <div className="flex items-center justify-between pt-2">
            <div className="h-4 w-24 rounded sf-skeleton" />
            <div className="h-8 w-28 rounded-lg sf-skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadingDashboard() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[#6A7E3F]/18 p-5 space-y-3">
            <div className="h-3 w-28 rounded sf-skeleton" />
            <div className="h-8 w-20 rounded sf-skeleton" />
            <div className="h-3 w-36 rounded sf-skeleton" />
          </div>
        ))}
      </div>
      <LoadingCards count={4} />
    </div>
  );
}
