"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  copyMarkdown,
  type MarkdownCopyFormat,
} from "@/lib/copyMarkdown";

const FORMAT_OPTIONS: Array<{ id: MarkdownCopyFormat; label: string }> = [
  { id: "formatted", label: "Formatted" },
  { id: "markdown", label: "Markdown" },
  { id: "plain", label: "Plain text" },
];

type Props = {
  markdown: string;
  disabled?: boolean;
  className?: string;
};

export function MarkdownCopyControl({
  markdown,
  disabled = false,
  className = "",
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-markdown-copy-root]")) return;
      setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy(format: MarkdownCopyFormat) {
    setMenuOpen(false);
    setError(null);
    if (!markdown.trim()) return;
    try {
      await copyMarkdown(markdown, format);
      setCopied(true);
    } catch {
      setError("Could not copy");
    }
  }

  const empty = !markdown.trim();

  return (
    <div
      data-markdown-copy-root
      className={`relative shrink-0 ${className}`.trim()}
    >
      <button
        type="button"
        data-markdown-copy-trigger
        disabled={disabled || empty}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={copied ? "Copied" : "Copy notes"}
        title={copied ? "Copied" : "Copy"}
        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary transition-colors hover:bg-text-primary/[0.06] hover:text-text-primary disabled:cursor-default disabled:opacity-40"
        onClick={() => {
          if (copied) return;
          setMenuOpen((open) => !open);
        }}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden />
        )}
      </button>
      {error ? (
        <p className="absolute right-0 top-full mt-1 whitespace-nowrap text-[11px] text-danger">
          {error}
        </p>
      ) : null}
      {menuOpen ? (
        <div
          data-markdown-copy-menu
          role="menu"
          aria-label="Copy format"
          className="absolute right-0 top-full z-20 mt-1 min-w-44 cursor-default rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg"
        >
          {FORMAT_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitem"
              className="flex w-full cursor-pointer px-3 py-1.5 text-left text-body-m text-text-primary hover:bg-bg-muted"
              onClick={() => {
                void copy(option.id);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
