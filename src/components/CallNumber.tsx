interface CallNumberProps {
  value: string;
  className?: string;
}

/** Typewriter-style call number, shown in the top corner of a card. */
export function CallNumber({ value, className = "" }: CallNumberProps) {
  return (
    <span
      className={`font-typewriter text-sm font-bold uppercase tracking-normal text-cat-ink ${className}`}
      aria-label={`Call number ${value}`}
    >
      {value}
    </span>
  );
}

export default CallNumber;
