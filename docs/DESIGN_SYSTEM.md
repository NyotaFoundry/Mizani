# Mizani design system

## Direction

Mizani is a financial tool, not a game. The interface should feel **calm, precise and trustworthy**:
restrained colour, generous whitespace, strong typographic hierarchy, medium roundedness and no decorative noise.
The tagline is **"Your money, in balance."** and it is the test every visual decision must pass.
The visual language follows the **official Mizani brand kit** (archived in `docs/brand/`): balance as the brand
idea, an M-shaped mark with a warm-gold focal dot, deep teal and emerald for trust, mint for progress,
warm gold as the single accent, soft-white/ink neutrals, and red strictly for errors. It also adopts
Material 3 Expressive's emphasis on hierarchy and containment while keeping radii deliberately medium.

References consulted:
- Official Mizani brand kit v1.0 (`docs/brand/BRAND_GUIDE.md`, `docs/brand/brand-tokens.json`) — canonical
- Material 3 Expressive guidance on hierarchy, containment and shape (m3.material.io, 2025–2026)
- Fintech UI/UX guidance on restrained palettes, neutral backgrounds and trust signals (The Skins Factory,
  Eleken, 2026)
- Android Compose typography guidance: tabular figures for money, editorial scale

## Colour

Canonical logo and accent tokens remain Deep Teal `#102A32`, Emerald `#087F72`, Mint `#76D7C2`,
Warm Gold `#E8BF6A`, Soft White `#F7FAF8`, Body Text `#17353D`, and Muted `#61777A`. App dark
surfaces use neutral charcoal shades so the page background and cards do not become true black or
deep teal.

**Light**
| Role | Hex | Use |
|---|---|---|
| Primary | `#087F72` emerald | default accent for actions and selected states; user accent is configurable |
| On primary | `#FFFFFF` | text/icons on emerald |
| Primary container | `#D8F3EA` | tinted surfaces, selected chips |
| On primary container | `#073E38` | text/icons on the emerald container |
| Secondary | `#865C19` warm gold, darkened for contrast | secondary emphasis, expense series |
| Secondary container | `#FFE8B8` | gold tinted surfaces |
| On secondary container | `#47300B` | text/icons on the gold container |
| Tertiary | `#3F6F76` muted deep teal | transfers |
| Tertiary container | `#D7E6E8` | transfer chips and tiles |
| Background | `#F7FAF8` soft white | page background |
| Surface | `#FFFFFF` | cards and sheets |
| On surface | `#17353D` ink | primary text |
| On surface variant | `#405A5E` | secondary text |
| Muted | `#61777A` | disabled and placeholder text |
| Outline | `#7B8F8A` | field and selector borders |
| Outline variant | `#E1ECE8` | hairlines, subtle separators |
| Error | `#B3261E` | errors only |

**Dark**
Mizani Primary `#76D7C2` mint, on-primary `#073E38`, container `#13594F`; secondary `#E8BF6A`,
on-secondary `#46310B`, container `#61471B`; tertiary `#9CC4C8`; background `#171A1C` and surface
`#222629` for soft charcoal, or background `#211F1D` and surface `#2A2825` for warm slate;
on-surface `#F0F3F3`; neutral containers provide visible separation between page, cards and controls;
error `#FFB4AB`, on-error `#690005`.

The default accent is emerald. Users can pick a custom accent with hue, saturation and brightness
controls or enter a six-digit hex value. The app derives light and dark tones with a contrasting
foreground, and the choice is stored in DataStore. Income stays emerald, expenses keep warm-gold
emphasis, and transfers stay muted teal across all accent choices. Ordinary expenses use on-surface
ink, **not red**. Warm gold is reserved for accents and emphasis (never small text on white). Red
appears only for real errors, overspend warnings and destructive actions.

### Personal appearance

- Appearance can follow the device or be set to light or dark mode.
- Dark mode offers soft-charcoal or warm-slate surfaces; neither uses true-black or deep-teal page
  backgrounds. Older saved dark-surface choices map to soft charcoal without changing the user's
  light/dark mode or accent selection.
- Shared cards and the bottom bar use a thin decorative edge: a quiet neutral outline in light mode
  and a low-opacity tint of the selected accent in dark mode. Surface tones still provide hierarchy;
  form controls keep the stronger outline role for legibility.
- Accent choices are stored in DataStore and apply to controls and decorative highlights throughout
  the app. Reset restores the Mizani emerald accent. Financial status and error colors remain
  semantic and do not change with the accent.
- Derive light and dark accent tones from the chosen color and select a contrasting foreground for
  controls in both modes.

## Shape

Medium roundedness throughout, from the brand kit (cards 16dp, buttons 12dp):

| Token | Radius | Use |
|---|---:|---|
| extraSmall | 6dp | tiny badges |
| small | 12dp | buttons, text fields, chip containers |
| medium | 16dp | cards, rows |
| large | 20dp | dialogs, bottom sheets |
| extraLarge | 22dp | hero cards, onboarding panel |

Avatars, progress tracks and status dots remain circular. Chips remain pill-shaped.

## Spacing

8-point rhythm, enforced through `Spacing`:

| Token | Value | Use |
|---|---:|---|
| xs | 4dp | icon/label gap |
| sm | 8dp | tight row gaps |
| md | 12dp | compact card padding, list rows |
| lg | 16dp | screen horizontal padding, card padding, section gap |
| xl | 24dp | hero internal spacing |
| xxl | 32dp | onboarding emphasis |
| bottomFab | 96dp | bottom content inset on tab screens |
| bottom | 32dp | bottom inset on sub-screens |

Rules:
- Every screen uses 16dp horizontal padding.
- Every card uses 16dp internal padding; compact metric cards may use 12dp.
- Top-level scroll content ends 96dp above the bottom to clear the FAB.
- Sub-screens end 32dp above the system navigation bar.
- Section titles sit outside cards on Home for clearer hierarchy.
- No content is placed under the status bar or navigation bar; onboarding/lock apply safe-drawing insets.

## Typography

System sans with tabular figures enabled for money. No custom font is bundled (offline, small APK).
- display 30–46sp bold; used for hero amounts and onboarding.
- headline 20–27sp semibold; screen and card titles.
- title 13.5–18sp semibold; rows and chips.
- body 12.5–16sp; explanatory copy.
- label 11–14sp medium/semibold; metadata and actions.
- Negative letter spacing on display/headline, positive tracking on small labels.
- Monetary values use `fontFeatureSettings = "tnum"` so columns align and values do not jitter.

## Components

- **Balance hero**: selected neutral/accent gradient with oversized low-opacity balance rings,
  masked across-wallet total, hairline period progress, and income/spending/net stats with a signed
  net value.
- **Safe-to-spend**: white card with warm-gold icon tile; amount and a one-line basis statement.
  Keep detailed methodology in supporting documentation.
- **Cash-flow summary**: income, spending and signed net are three compact stats inside the balance
  hero rather than a competing summary card.
- **Transaction row**: 42dp rounded-square category tile, title, wallet/date, signed amount;
  transfer icon + destination.
- **Insight card**: tinted semantic surface, title and concise body. Show an in-app explanation only
  when it materially changes how users should interpret the metric.
- **Dialogs**: `surfaceContainerHighest` container, `onSurface` title/body, and `onSurfaceVariant` for secondary details.
- **Inputs**: 12dp radius, 56dp height, currency prefix, inline supporting text.
- **Currency picker**: full-height searchable dialog capped at 560dp over the current-only
  currency catalog (ISO country currencies plus curated defaults); search matches code, name and
  symbol, and historical codes still resolve when formatting old records.
- **Buttons**: 12dp radius, 52dp primary height, filled primary; outlined secondary; text actions otherwise.
- **Charts**: category donut and six-month cash-flow bars; every chart has a text summary
  and a TalkBack description.
- **Home**: one scrolling dashboard. A full-width gradient balance hero opens the content at every
  size; at 700dp and above it spans the full content width above two 16dp-separated columns (quick
  actions, recent activity, wallets and insight on the left; spending, coming up and momentum on the
  right), capped at 1180dp. Below 700dp the same sections stack in a single 680dp column. The hero
  adds a hairline period-progress track and, at 520dp or wider, a horizontal income/spending/net
  band. Spending carries a seven-day pulse; coming-up rows use date badges. The header stacks the
  period menu under the greeting below 380dp or at large font scale. Quick actions are one row of
  four divided tiles at normal scale and a 2x2 grid below 300dp or at large font scale.
- **Insights**: the same responsive page pattern as Home — a single 680dp column below 700dp of
  content width, two columns at 700dp and above, capped at 1180dp. The cash-flow hero and export
  action live in the app bar.
- **More**: a two-column hub at 600dp of content width, single column below it, following the same
  content-width cap.
- **Settings**: a centered 680dp reading-width column with section accent headers; layout only,
  with no change to behavior or labels. Arriving from a balance-visibility prompt focuses the
  Security/App lock section and shows an inline explanation.
- **Navigation**: five-tab Material bar (Home, Activity, Insights, Bills, More) and a
  prominent Add action on Activity, Insights and More. Home owns its quick actions and never shows
  the global Add FAB; bottom labels stay visible from 300dp and hide only for very large type.
  Routes keep an opaque background. A 220 ms entrance is interruptible and never gates input.
  Shared interactive cards and Save use a 120 ms press response at 96% scale with ripple.
  Auto checks the system animator setting, power saver and low RAM at resume. Full still
  respects disabled system animations. Reduced and Off skip these decorative transitions.
- **Expense entry** puts the amount above transaction type. Keep the active wallet and
  category by Save. Announce success immediately with Undo for a new manual expense.
  Keep the shortcut free of user data and behind onboarding, legal acceptance and app lock.
- **Foldable navigation**: in a half-open posture the book sidebar and tabletop dock are
  navigation-only: a compact Mizani header, the five destinations and one privacy line. They do not
  repeat Home's quick actions or the workspace name. Home keeps its "Record activity" card; on
  Activity, Insights and More the global Add FAB remains available and opens the pane-contained
  add chooser. Flat and closed postures keep the existing bottom bar/rail and FAB behavior.
- **Foldable dialogs and sheets**: dialogs and the add chooser are constrained to the content pane
  with `FoldAwareDialogHost`; they never span the hinge. In a half-open posture the add chooser is a
  rounded dialog instead of a bottom sheet, with the same four recording destinations. Flat and
  closed postures keep the existing bottom sheet and dialog behavior.

## Foldable layout

A separating hinge creates two non-overlapping panes; the hinge gap is never used for content.

- **Book (vertical hinge)**: the leading pane hosts the persistent navigation sidebar; the
  trailing pane hosts the current screen.
- **Tabletop (horizontal hinge)**: the top pane hosts the current screen; the bottom pane hosts the
  navigation dock.
- **Flat/closed**: the full window is used with the existing navigation bar or rail.

Panes are used only when both are usable (book >=300dp per pane, tabletop >=260dp per pane);
otherwise the larger pane takes the content and the smaller becomes a compact icon-only navigation
pane or a branded backdrop. Each pane applies its own safe-drawing insets, and dialogs and sheets
are contained in the content pane.

## Accessibility

- All tappable controls are at least 48dp.
- Colour is never the only signal: amounts are signed and transfer rows show "Transfer to".
- Donut and bar charts expose content descriptions and accompanying legends.
- Type scale supports large-font rendering; amounts are allowed to wrap to two lines in compact cards.
- Dark mode uses WCAG-AA contrast for text and amounts.
