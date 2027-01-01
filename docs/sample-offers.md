# Review sample offers before launch

The demo sells a template. Its commercial terms and service hours belong to that example. Compare the rendered pages with your approved copy, including published page settings, structured data and the mobile view.

| Where | What to check |
| --- | --- |
| `/contact`, `/agencies`, `/refunds` | Set the email in `src/site.ts`, and the hours and optional response sentences in `src/text/layout.json`. Use `replies.contact` for general support and `replies.agency` for applications. Leave an entry empty to omit a target. Compare introductions, form confirmations and email links with forms disabled. Review refund eligibility separately. |
| Newsletter and `/cart` | Submit a test signup. Check confirmation, consent and any offers against active discounts, then try a returning customer. The demo’s WELCOME10 is a general merchandise discount. Remove sample promotions before opening the shop. |
| `/licenses`, product pages, `/agencies`, `/faq` and `/terms` | Compare each tier’s scope, update term, continued use, support and upgrade path. Check that product details use the published description and that optional announcements also make sense on service pages. Test the invitation and missing-access instructions. Order history shows status and items. The template does not deliver repository invitations. |
| `/checkout`, `/faq`, payment listings and guides | Compare payment copy with the methods in the site’s quote. A sample PayFast listing does not turn PayFast on. The website’s provider is chosen in `src/payments.ts`. [Take payments](payments.md) |

Repeat with a second brand, different hours, a two-day response target and no welcome promotion. Check the built page metadata as well as visible text. Record any stale claims and the time it took to find them.

## Optional licence estimate pilot

For a test site using the example USD catalogue, set `PUBLIC_LICENCE_PILOT=1` at build time with `auth`, `order-history` and `commerce` enabled. Set `site.email` to a test inbox. Open **Account → Orders** with a simulated purchase. Unset the variable and rebuild to remove the pilot.

The panel estimates coverage from a single fulfilled, paid licence order. Updates end on the UTC purchase anniversary, using 28 February after a leap day. The original amount paid after discounts is the proposed credit toward an available higher tier. The pilot only reconciles one unit without shipping or tax. It directs ambiguous orders, bundles, refunds and multiple purchases to support. Price checks use the public catalogue. Requests open email drafts.

Support must verify eligibility, past credits, renewals and the final difference. The estimate cannot grant rights, charge the buyer or establish whether an upgrade was completed. Compare solo and agency buyers with the pilot off and on. Ask what they can keep using, when updates end and how they would upgrade. Record correct answers, support requests and independently confirmed completions before considering automation.
