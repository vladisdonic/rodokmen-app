export function Placeholder({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-12 md:px-6 md:py-16">
      <p className="text-xs tracking-[0.08em] text-ink-3 uppercase">{eyebrow}</p>
      <h1 className="font-serif text-[44px] leading-none md:text-[56px]">{title}</h1>
      {children && <div className="text-[15px] leading-relaxed text-ink-2">{children}</div>}
    </section>
  );
}
