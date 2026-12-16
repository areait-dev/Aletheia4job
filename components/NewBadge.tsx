export default function NewBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-red-600 text-white whitespace-nowrap">
      {count} {count === 1 ? "nuovo" : "nuovi"}
    </span>
  );
}
