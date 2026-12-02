import Link from "next/link";

export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <circle cx="4" cy="5" r="1.5" />
      <circle cx="20" cy="6" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M5.2 6l4.6 4.2M18.7 7.2l-4.5 3.4M14.3 14l2.9 4.6" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Novákovci – súhvezdie">
      <span className="text-accent">
        <LogoMark />
      </span>
      <span className="font-serif text-[24px] leading-none md:text-[26px]">Novákovci</span>
    </Link>
  );
}
