# Chrome Web Store material

What the store listing is made of, kept with the code so the listing and the
extension change together.

| File | What it is |
|---|---|
| `listing.md` | The text for every field of the Developer Dashboard |
| `screenshots/` | Five 1280 × 800 screenshots |
| `promo-small.png`, `promo-marquee.png` | The 440 × 280 and 1400 × 560 promotional tiles |
| `demo-article.html` | The page the screenshots are taken over |
| `shots.ts` | Makes the screenshots and the tiles |

```sh
bun run ext:zip      # builds, then writes apps/extension/clench-chrome-<version>.zip
bun run ext:shots    # makes the screenshots and promo tiles again
```

`ext:shots` loads the test build of the extension into Playwright's Chromium
and drives the real reader over `demo-article.html`, served under the site's
own address so the card names it. Run it again whenever the reader's look
changes.

## Publishing

The first upload is made by hand, because the store's API cannot create an
item ("The API can not create new items",
[Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api)).

1. `bun run ext:zip`.
2. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole),
   **Add new item** and upload the zip.
3. Fill in the Store listing, Privacy and Distribution tabs from `listing.md`.
4. **Submit for review.**

For a later version, raise the version (`bun run version:set`), run
`bun run ext:zip`, and upload the new zip to the same item.

## The rules this follows

- **Images.** "Only the store icon and at least one screenshot are
  mandatory." Screenshots: "Square corners, no padding (full bleed)" and
  "1280x800 or 640x400 pixels", up to five. Promotional images: "Small:
  440x280 pixels", "Marquee: 1400x560 pixels".
  ([Supplying Images](https://developer.chrome.com/docs/webstore/images))
- **Icon.** "The actual icon size should be 96x96 (for square icons); an
  additional 16 pixels per side should be transparent padding, adding up to
  128x128 total image size." `public/icons/icon-128.png` is drawn that way;
  the 16, 32 and 48 px icons fill their squares.
  ([Supplying Images](https://developer.chrome.com/docs/webstore/images))
- **Summary.** The manifest's description is "no more than 132 characters".
  ([Manifest: description](https://developer.chrome.com/docs/extensions/reference/manifest/description))
- **Privacy policy.** Reading the page counts as handling user data even
  though nothing leaves the browser: handling includes "Clipping or scraping
  content from a website that the user visits", and "Extensions are required
  to disclose how they handle user data, even when data is processed or
  stored locally on a user's device". So the listing needs a privacy policy
  ("Post a privacy policy in the Chrome Web Store Developer Dashboard") and
  the data-usage form discloses website content.
  ([User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq))
- **Limited Use statement.** "An affirmative statement that your use of the
  data complies with the Limited Use restrictions must be disclosed on a
  website belonging to your extension". It is on the site's privacy page.
  ([Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use))
