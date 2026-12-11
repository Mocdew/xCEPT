// Phase 1 placeholder: only the demo strip and the brand mark, so a deploy can be checked.

function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="var(--ink)" />
      <path
        d="M5.5 9V7A1.5 1.5 0 0 1 7 5.5h2M15 5.5h2A1.5 1.5 0 0 1 18.5 7v2M18.5 15v2a1.5 1.5 0 0 1-1.5 1.5h-2M9 18.5H7A1.5 1.5 0 0 1 5.5 17v-2"
        fill="none"
        stroke="#fff"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="m8.6 12.2 2.3 2.3 4.5-4.7"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <p className="demo-strip">
        <strong>Demo</strong>
        <span>Test tokens, no real money · BNB Smart Chain Testnet</span>
      </p>
      <main
        style={{
          minHeight: "calc(100dvh - 33px)",
          display: "grid",
          placeItems: "center",
        }}
      >
        <h1 className="brand brand--lg">
          <BrandMark className="brand__mark" />
          <span>xCEPT</span>
        </h1>
      </main>
    </>
  );
}
