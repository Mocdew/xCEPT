// Phase 1 placeholder: the brand mark, so a deploy can be checked. The demo
// strip comes from the root layout.

import { BrandMark } from "./ui/icons";

export default function Home() {
  return (
    <main style={{ flex: 1, display: "grid", placeItems: "center" }}>
      <h1 className="brand brand--lg">
        <BrandMark className="brand__mark" />
        <span>xCEPT</span>
      </h1>
    </main>
  );
}
