// Inline icons from the concept's sprite: 1.6px stroked line icons, drawn in currentColor.

export function BrandMark({ className }: { className?: string }) {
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

export function ScanIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3.75 7.25V5.5A1.75 1.75 0 0 1 5.5 3.75h1.75M12.75 3.75h1.75a1.75 1.75 0 0 1 1.75 1.75v1.75M16.25 12.75v1.75a1.75 1.75 0 0 1-1.75 1.75h-1.75M7.25 16.25H5.5a1.75 1.75 0 0 1-1.75-1.75v-1.75M3.75 10h12.5" />
    </svg>
  );
}

export function AlertIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M8.7 3.9a1.5 1.5 0 0 1 2.6 0l5.9 10.25a1.5 1.5 0 0 1-1.3 2.25H4.1a1.5 1.5 0 0 1-1.3-2.25z" />
      <path d="M10 8v3.5M10 13.9v.1" />
    </svg>
  );
}
