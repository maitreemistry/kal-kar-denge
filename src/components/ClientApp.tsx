"use client";

import dynamic from "next/dynamic";

// The app relies on localStorage, the microphone and notifications, so render it in the browser only.
const App = dynamic(() => import("./App"), {
  ssr: false,
  loading: () => (
    <main className="grid flex-1 place-items-center text-sm text-muted">Loading Kal Kar Denge…</main>
  ),
});

export default function ClientApp() {
  return <App />;
}
