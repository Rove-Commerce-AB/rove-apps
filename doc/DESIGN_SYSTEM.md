Designen ska vara subtil och enkel.

Design och UX ska påminna om Notion, Supabase, Github.

När nya sidor skapas ska alltid en analys göras om det finns liknande komponenter i lösningen som kan återanvändas för att göra det så enhetligt och lättnavigerat som möjligt.

## `…`-menyer (context menus)

Referensimplementation: statuskolumnens meny på Work-boarden (`WorkProjectPageClient`).

Samma mönster ska användas för chip-/rad-actions i Work (releaser, sprintar, m.fl.) och övriga ställen där en diskret `…`-meny är lämplig.

### Trigger

- Ikon: `MoreHorizontal` (inte `MoreVertical`, om det inte finns ett starkt skäl).
- Diskret: låg kontrast i viloläge, tydligare på hover.
- `aria-haspopup="menu"`, `aria-expanded`, och en beskrivande `aria-label`.

### Panel

- Portal till `document.body`, `position: fixed`, `z-50`.
- `min-w-44 rounded-lg border border-border-subtle bg-bg-default py-1 shadow-lg`.
- Stängs på outside click och `Escape`.

### Menyposter

- Ren text — **inga ledande ikoner** på vanliga actions.
- Typografi: `text-body-m`.
- Rad: `flex w-full px-3 py-1.5 text-left … hover:bg-bg-muted`.
- Labels utan trailing `…` (`Edit`, `Delete`, inte `Edit…`), om inte etiketten faktiskt betyder “öppnar mer UI” och det redan är etablerat i samma yta.
- Disabled: `disabled:opacity-40`.

### Avvikande / speciella rader

- **Destructiva** actions (`Delete`, `Remove`): `text-danger hover:bg-danger/10`, föregångna av en tunn separator (`my-1 border-t border-border-subtle`).
- **Checkbox-liknande** val (t.ex. filter/toggle i menyn): label till vänster, `Check` till höger (`text-text-primary` när valt, annars `text-transparent`).
- Sektionsrubrik vid behov: `px-3 py-1 text-caption text-text-tertiary`.

### Undvik

- Ikon + text-rader i stil med “sprint-menyn innan den alignades” — det ska inte återinföras.
- Avvikande hover (`hover:bg-text-primary/[0.06]`), `text-[13px]`/`text-sm` i stället för `text-body-m`, eller annan padding (`px-2` / `p-1`) utan anledning.
- Att blanda flera meny-looks i samma produktarea (t.ex. Work).
