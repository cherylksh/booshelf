/** Shared page footer from the card-catalogue design. */
export function SiteFooter() {
  return (
    <footer className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-cat-line px-6 py-5 md:px-14">
      <p className="flex-1 font-display text-[13px] text-cat-ink">A place for everything. A little less buying.</p>
      <p className="whitespace-pre font-typewriter text-xs text-cat-muted">
        PRIVATE BY HOUSEHOLD  /  YOUR THINGS, YOUR RECORDS
      </p>
    </footer>
  );
}

export default SiteFooter;
