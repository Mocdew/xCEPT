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

export function WalletIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M14.75 6.75V5.5a1 1 0 0 0-1-1h-8A1.75 1.75 0 0 0 4 6.25v7.75a1.75 1.75 0 0 0 1.75 1.75h9.5a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1H5.75A1.75 1.75 0 0 1 4 5" />
      <circle cx="12.75" cy="11.25" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ExternalIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M8.5 4.5H6a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 6 15.5h8a1.5 1.5 0 0 0 1.5-1.5v-2.5M11.5 4.5h4v4M15.5 4.5 9.5 10.5" />
    </svg>
  );
}

export function CheckIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="m4.75 10.5 3.25 3.25 7.25-7.5" />
    </svg>
  );
}

export function DisplayIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <rect x="3" y="4" width="14" height="9.5" rx="1.75" />
      <path d="M7.5 16.5h5M10 13.5v3" />
    </svg>
  );
}

export function LinkIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M8.6 11.4a2.9 2.9 0 0 0 4.1 0l2.4-2.4A2.9 2.9 0 0 0 11 4.9l-.7.7M11.4 8.6a2.9 2.9 0 0 0-4.1 0l-2.4 2.4A2.9 2.9 0 0 0 9 15.1l.7-.7" />
    </svg>
  );
}

export function InfoIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="7" />
      <path d="M10 9.25v4.25M10 6.6v.1" />
    </svg>
  );
}

export function BackIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M12.25 4.75 7 10l5.25 5.25" />
    </svg>
  );
}

export function DeleteIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M7.4 5h8.1A1.5 1.5 0 0 1 17 6.5v7a1.5 1.5 0 0 1-1.5 1.5H7.4L3 10z" />
      <path d="m9.75 8 4 4m0-4-4 4" />
    </svg>
  );
}

export function CopyIcon({ className = "ic" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
      <rect x="7.25" y="7.25" width="8.5" height="8.5" rx="1.75" />
      <path d="M12.75 7.25V6a1.75 1.75 0 0 0-1.75-1.75H6A1.75 1.75 0 0 0 4.25 6v5A1.75 1.75 0 0 0 6 12.75h1.25" />
    </svg>
  );
}
