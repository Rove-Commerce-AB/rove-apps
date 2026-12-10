import { ExternalLink } from "lucide-react";
import { allabolagCompanyUrl } from "@/lib/radar/orgNumber";

type Props = {
  organizationNumber: string;
  /** Accessible name; defaults to “Open on Allabolag”. */
  label?: string;
  className?: string;
  /** Icon-only (tables) or labelled text link (sections). */
  variant?: "icon" | "text";
};

export function AllabolagLink({
  organizationNumber,
  label = "Open on Allabolag",
  className = "",
  variant = "icon",
}: Props) {
  const href = allabolagCompanyUrl(organizationNumber);
  if (!href) return null;

  if (variant === "text") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex items-center gap-1 text-text-link hover:underline ${className}`.trim()}
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
      >
        Allabolag
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex shrink-0 items-center text-text-tertiary hover:text-text-primary ${className}`.trim()}
      aria-label={label}
      title={label}
      onClick={(event) => event.stopPropagation()}
    >
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
