# Mizani design review

## Follow a payment from entry to receipt

A cash ride and rent by phone make the rhythm of an ordinary day visible. The example totals UGX 254,000 across two transactions, including the UGX 1,000 fee once. Those same figures anchor the website, [launch art](docs/launch/feature-graphic.png) and field exercise. Uganda is a working example pending confirmation of launch countries.

- **Start at the amount.** Android focuses the numeric field and puts likely increments within reach. Show the wallet and category again by Save. Reuse eligible choices, never the prior amount. Leave receipt review and duplicate checks intact. Undo targets only the new manual expense. The setting for motion stays outside the payment path.
- **Let the figures carry the design.** Use the existing dark teal, cream paper and gold accents. A short set of diagonal lines marks a section like a tally. The website sets the story in a serif, with aligned tabular amounts and a locally served portrait. Mobile layouts stack the day’s payments. Keep the brand mark, existing credited artwork and OS text styles. No pan-African motif or implied endorsement.
- **Keep the interface legible.** Put labels beside icons, keep text alternatives to charts and render the final total immediately. Wrap choices and scroll the form at compact widths. Preserve contrast in dark mode. Check focus, 200% text, screen readers and glare on a low-cost phone before approval.
- **Use motion as feedback.** Full uses a 120 ms press and a 220 ms entrance on supported Android and web controls. Interruptions must leave the expense saved. Android Auto checks power saver and low RAM on resume. Web Auto uses available low-memory and data-saving hints. CSS honors reduced motion. The SwiftUI preview follows system accessibility settings. Reduced and Off omit the custom movement. Standard system controls may still animate.
- **Plan for language differences.** Keep new reusable Android control labels in resources. Keep stored category keys stable, translate display labels separately and never rename a personal category. Test zero, two and three fraction digits and separate currencies. Validate long strings and spoken money with native Swahili, French and Luganda speakers before releasing any translations.

## Reference decisions

[GSMA connectivity research](https://www.gsma.com/somic/wp-content/uploads/2025/11/The-State-of-Mobile-Internet-Connectivity-2025-Barriers-to-Mobile-Internet-Adoption-and-Use.pdf#page=22) informed offline entry, locally served media and deferring QR generation. [Mobile money adoption](https://www.gsma.com/sotir/wp-content/plugins/plugin_gsma_sotir/reports/The-State-of-the-Industry-Report-2026_English.pdf#page=14) informed the two-wallet exercise. See [market notes](docs/launch/README.md).

The [MoneyPal listing](https://play.google.com/store/apps/details?hl=en&id=com.anonymous.MoneyPal) is a possible match for the name supplied. Borrow the idea of following a category to the underlying spending, with Mizani’s own payment rows and fees. Neither [design post](https://x.com/UxDamini_/status/2135068718527119649) nor [engineering thread](https://x.com/neropursue/status/2136770507726872718) was readable here. No reference screenshots were attached and nothing was downloaded from them.

## Remaining work

The changes concentrate on daily entry, shared controls, navigation, charts, preview appearance and the website. Continue the [design system](docs/DESIGN_SYSTEM.md) through older forms. Legacy hard-coded copy, some standard buttons, list removals, totals, accessible device testing and iOS parity remain open. Avoid delaying or interpolating a financial value to demonstrate animation.
