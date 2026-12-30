import { colors } from "@upahere/core/brand/colors";

export default function HomePage() {
  return (
    <main
      className="flex min-h-dvh flex-col justify-end gap-3 p-6"
      style={{ backgroundColor: colors.narra, color: colors.capiz }}
    >
      <h1 className="text-5xl font-semibold">UpaHere</h1>
      <p className="text-lg">Every room, every tenant, all here.</p>
    </main>
  );
}
