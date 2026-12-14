import { LoadingState } from "@/components/states";

export default function Loading() {
  return (
    <main
      className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12"
      id="main-content"
    >
      <LoadingState />
    </main>
  );
}
