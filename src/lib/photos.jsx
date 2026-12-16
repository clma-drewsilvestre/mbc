// Drink photos cut from the printed Signature Ten board (public/menu/<slug>.webp).
// A new menu item without a photo falls back to a gold cup outline.
const WITH_PHOTO = new Set([
  'apprentice', 'associate', 'specialist', 'hustler', 'operator',
  'visionary', 'strategist', 'founder', 'closer', 'ceo',
]);

export const BADGE_IMAGES = {
  'Top Seller': '/menu/badge-top-seller.webp',
  "Mentor's Choice": '/menu/badge-mentors-choice.webp',
};

export function DrinkPhoto({ slug, alt, className = '', dim = false, eager = false }) {
  if (!WITH_PHOTO.has(slug)) {
    return (
      <div className={`grid place-items-center ${className}`} aria-hidden="true">
        <svg viewBox="0 0 64 64" className="w-1/2 h-1/2 text-accent/60" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M14 22h32l-3 30a4 4 0 0 1-4 4H21a4 4 0 0 1-4-4z" /><path d="M46 28h4a6 6 0 0 1 0 12h-5" /><path d="M24 8c-2 3 2 5 0 8M32 8c-2 3 2 5 0 8" />
        </svg>
      </div>
    );
  }
  return (
    <img src={`/menu/${slug}.webp`} alt={alt} width="320" height="320"
      loading={eager ? 'eager' : 'lazy'} decoding="async"
      className={`object-contain mix-blend-lighten ${dim ? 'grayscale opacity-40' : ''} ${className}`} />
  );
}
