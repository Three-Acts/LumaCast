# Website analytics

Enable the `analytics` capability on the registered site, choose a provider and enter its ID in Source under **Settings → Analytics & SEO**, then publish. Settings are read during the static build, so a change needs a publish. A visitor's own choice applies immediately. Demo builds leave analytics off unless the local capabilities include `analytics`. Staging and editor previews never track visits.

## Consent

| **Tracking** in Source | What the website does |
| --- | --- |
| Ask for permission | Records nothing until a visitor allows it. A small panel asks on the first page that records visits, with two equal buttons. |
| Track without asking | Records from the first visit. Someone whose browser sends [Global Privacy Control](https://globalprivacycontrol.org/) is left out unless they allow it. |
| Don't track | Loads nothing. The provider and ID stay saved for later. |

**Analytics preferences** in the footer lets anyone change their mind on a site that tracks. The choice is saved in the browser for the current provider and ID, and other open tabs follow it. If saving fails, it applies only to the current page, and the footer says so. Which option a website may use depends on where its visitors are. That is the owner's decision.

Withdrawing stops further events. It cannot recall what was already sent, and existing cookies and provider records are left alone. Allowing again resumes future events without repeating a page view.

## What is recorded

Every website records the same events, whichever provider it uses. The list is `ANALYTICS_EVENTS` in `@three-acts/sdk/analytics`, which Source's Analytics area reads too.

| Event | When | Details sent |
| --- | --- | --- |
| `page_view` | A page opens. | |
| `scroll` | A visitor first sees 25%, 50%, 75% and 90% of a page. | `percent_scrolled` |
| `click` | A visitor follows a link or presses a button. | `link_text`, `link_url`, `outbound` |
| `form_start` | A visitor first types in a form. | `content_id`, the form's name |
| `form_submit` | A form is sent and accepted. | `content_id` |
| `contact_submitted`, `enquiry_submitted`, `newsletter_signup_requested` | That form is sent and accepted. | |

A new form needs `data-form="its-name"` on its `<form>` and a call to `recordFormSubmit("its-name", honeypot)` after the platform accepts it. Forms from Source already have both.

### Only on the LumaCast website

`src/luma` adds these with `recordSiteEvent`. Source's reports don't read them, so look at them in Google Analytics.

| Event | When | Details sent |
| --- | --- | --- |
| `file_download` | A visitor presses an installer link, on any page. Whether the download finished is unknown. | `installer_system`, `installer_version`, `app_name`, `file_name`, `file_extension`, `link_url` |
| `tour_select` | A visitor chooses a workspace or point in the product tour. What plays by itself doesn't count. | `workspace`, `feature` |
| `docs_search` | A search ends, by opening a guide or closing the search. The words are never sent. | `search_results`, `guide` |

Each `click` there also has `link_area`, from the nearest `data-link-area`, because several buttons have the same words. Google's own download event misses `.dmg`, `.AppImage` and `.deb` files, so turn it off with the rest of Enhanced Measurement. LumaCast has no forms, so it remembers nothing about a visit in the browser.

Source counts the forms themselves, so a form that analytics never hears of still counts. To explain the difference, each form also tells the platform whether this page was recorded: `recorded`, or why it wasn't.

| Sent with a form | Why |
| --- | --- |
| `refused` | The visitor said no, or their browser asks websites not to track on a site that doesn't ask. |
| `unanswered` | The visitor hasn't answered the question. |
| `blocked` | Google's script didn't load, usually because of an ad blocker. |
| `unrecorded` | A page that records nobody, such as the cart, or a website with tracking off. |

Source compares its count with Google Analytics, so these are only exact for Google's script. A blocker that lets the script load and stops what it sends later still says `recorded`, and Source shows those forms without a known reason. Nothing is sent while the script is still loading. This is one word in the form's address, `?analytics=`, and says nothing else about the visitor. `apiFetch` in `src/lib/public-api-client.ts` and `createCustomFormSender` both add it, so a new form that uses either has it already.

Form contents and customer details are never sent to the provider. Addresses lose their fragment and every query parameter except campaign and ad click tags. A referrer is reduced to its website. Account, cart, checkout and sign-in pages record nothing, and neither do links to them, whose text can hold a name.

## Where an enquiry came from

A visitor who allows tracking is also remembered in their own browser: the ad that brought them and the pages they open. When they send a form, booking or order, that goes with it, and staff see it on that record in Source under **What brought them**. This works with every provider, also where the provider's script is blocked. It does nothing on a website without the `analytics` capability and a provider, because nothing there asks the visitor.

| Kept | Details |
| --- | --- |
| The ads they came through, at most 5 | The `utm_` tags source, medium, campaign, content and term, the day, and which of the pages came after it. With more than 5, the first and the latest stay. A link with only a Google or Microsoft click ID counts as `google / cpc` or `bing / cpc`. The click ID itself is never kept. |
| The website that linked to them | Its name only. Sent when no ad brought them, with the day it did, or the day they first came when none linked to them. |
| Pages opened | Paths without their query, at most 20. The first page and the latest ones stay when a visit is longer. |

- Nothing is saved before the visitor allows it. If they allow it on a later page, the earlier pages of that visit, and the ad, come from the browser's own history. Browsers without that history give only the page before.
- Each item is forgotten after 30 days, and all of it as soon as the visitor turns tracking off.
- It belongs to one browser. Nobody is matched across devices or records, so an ad seen on a phone is missing from an order placed on a laptop.
- Private pages are never listed: account, cart, checkout and sign-in pages, in every language. Add others to `privatePages` in `src/lib/analytics-events.ts`, for example a clinic's page about one treatment. Analytics then records nothing on them either.
- Don't put `utm_` tags on links between the website's own pages. They would count as a new ad.
- A visitor can change what their browser holds, so the platform checks it and shows it as plain text. A form or order never fails because of it.

It travels in the `X-Visit-Source` header of `POST /forms/submit` and `POST /shop/checkout`, which `src/lib/website-env.ts` adds to the SDK's requests. A custom form sent through `createCustomFormSender` has it already.

## Providers

- **Plausible.** Allow browser connections to `https://plausible.io/api/event` if the site uses a content security policy. Events appear under their label, such as `Form submit`. Add the ones you need as goals. [Plausible Events API](https://plausible.io/docs/events-api)
- **Google Analytics 4.** Use a dedicated tag without advertising destinations. Turn off Enhanced Measurement in the data stream, or page views, scrolls, clicks and forms are counted twice. Register the event-scoped custom dimensions `link_text` and `outbound` to see them in Google Analytics as well. Advertising consent is always denied. [Google tag privacy settings](https://developers.google.com/tag-platform/security/guides/privacy) · [Enhanced Measurement settings](https://support.google.com/analytics/answer/9216061)
- **Google Tag Manager.** Enter the container ID. Each event is pushed to `dataLayer` under its own name with the details above, `page_location` and `page_referrer`. Add a GA4 event tag that sends the same parameters, triggered by a custom event that matches `page_view|scroll|click|form_.*|.*_submitted|newsletter_signup_requested` (for LumaCast also `file_download|tour_select|docs_search`), and turn off automatic page views. The container loads only when tracking is allowed, with advertising consent denied. Whatever else the container loads is up to whoever manages it. [Data layer](https://developers.google.com/tag-platform/tag-manager/datalayer)
- **Fathom.** Enter the site ID from Fathom. Its script loads from `https://cdn.usefathom.com` only after consent, with automatic tracking off. Allow that host for scripts, images and connections if the site uses a content security policy. The template sends a clean page address, but the script itself adds an external referrer and reads the page’s query string, including `name`, `q`, `s`, `keyword`, `ref`, `gclid` and `msclkid`. The template therefore sends nothing to Fathom while an address has any parameter other than the `utm_` campaign tags and the ad click tags `gclid`, `gad_source`, `gad_campaignid`, `gbraid`, `wbraid`, `msclkid` and `fbclid`. Ad visits are counted, and visits with any other parameter are not. It also sends a time-on-page request when a visitor leaves. Withdrawing consent sets Fathom’s own `blockFathomTracking` browser setting, which stops all of these. If browser storage is unavailable, that departure request can still be sent once. [Fathom script settings](https://usefathom.com/docs/script/script-advanced)

After the first grant, withdrawing sets the Google tag’s measurement disable flag and queues a [consent update](https://developers.google.com/tag-platform/security/guides/consent) denying analytics storage. Granting again clears the flag and queues a granted update before the next event. Advertising consent stays denied. Plausible uses direct requests and has no loaded tag to reset. A local stub can verify the template’s commands and events. Verify actual provider storage and network behaviour separately for the deployed configuration.

## Search and AI discovery

Apply the API database migration `20261218092801_site-discovery.sql` before deploying the new settings. Publish the site settings record to update the generated files. Existing sites retain their previous crawler permissions.

- Turning off **Allow search engine indexing** adds `noindex,nofollow` to pages and omits both the sitemap and `llms.txt`. The general rule in `robots.txt` keeps pages crawlable so [search engines can read noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing).
- **Block AI search crawlers** requests that OAI-SearchBot and Claude-SearchBot skip the site. **Block AI training crawlers** independently disallows GPTBot, ClaudeBot and Google-Extended. See [OpenAI’s bot controls](https://developers.openai.com/api/docs/bots/) and [Anthropic’s crawler controls](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler). [Google-Extended](https://developers.google.com/crawling/docs/google-extended) also covers some Gemini grounding uses. These requests rely on crawler cooperation. Keep private content behind authentication.
- **Disable llms.txt** omits the public Markdown guide. When enabled, the guide uses the same published, indexable canonical pages as the sitemap. The [llms.txt proposal](https://llmstxt.org/) provides a discovery format. It gives no guarantee of search inclusion or restrictions on model training.
