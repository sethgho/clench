# Chrome Web Store listing

Everything the Developer Dashboard asks for, in the order of its tabs. Paste
the text as it is. Google's wording for each rule is quoted in
[README.md](README.md).

## Package

Upload `apps/extension/clench-chrome-<version>.zip` (`bun run ext:zip`). The
name, the summary and the icon come from the manifest:

- **Name:** clench
- **Summary:** Read the page you are on one word at a time. Runs entirely in your browser; nothing is sent anywhere.

## Store listing

### Description

```
Read the page you are on one word at a time.

Don't have an AI summarize everything: read the post yourself. Clench shows the article in front of you one word at a time, at one fixed point, with one letter of each word in red. That letter is the pivot, where your eye wants to land, and it never moves. Your eyes stop travelling across the line, and you read faster without skimming.

HOW IT WORKS

• Press the clench button, or Alt+Shift+R, on any web page or PDF. A card shows the title, how long the piece is, its sections, and how many minutes it will take at your speed.
• Hold Space to read. Let go and it stops, and the sentence you were in appears with your word marked, so you never lose your place.
• Scroll or press the up and down arrows to change speed, from 100 to 1,500 words a minute. The left and right arrows step by sentence.
• A map down the edge shows the shape of the article. Point at it to see the section, click to go there.
• Esc closes the reader and puts the page back exactly as it was.

The timing slows at commas, at the end of a sentence and at a new paragraph, and gives long words a little more time. Four themes, light and dark, and the keys can be changed.

WHAT IT WILL NOT DO

• Summarize. There is no AI anywhere in it.
• Rewrite. The words are the author's, in the author's order. Code blocks and tables cannot be read a word at a time, so they are left out, and the card tells you so before you start.
• Phone home. There is no server, no account, no analytics and no ads. Everything happens in your browser. The only request it ever makes is to the site you are on, for a PDF you have open there.

PRIVATE BY CONSTRUCTION

Clench reads a page only when you press its button, and only that page. It has no access to your other tabs or your history. The page is handled inside your browser and dropped when you close the reader. Your settings are kept on your device.

It works on the page as your browser has already drawn it, so it reads pages you are signed in to and pages built by scripts the same as any other. Chrome does not allow extensions on its own pages or on the Chrome Web Store.

Open source, MIT licensed: https://github.com/sethgho/clench
Also for the terminal, the web, iPhone and Mac: https://clench.sethgholson.com
```

### Category and language

- **Category:** Tools (under Productivity)
- **Language:** English

### Graphic assets

| Field | File |
|---|---|
| Store icon, 128 × 128 | `apps/extension/public/icons/icon-128.png` |
| Screenshot 1 | `screenshots/01-card.png` |
| Screenshot 2 | `screenshots/02-reading.png` |
| Screenshot 3 | `screenshots/03-paused.png` |
| Screenshot 4 | `screenshots/04-map.png` |
| Screenshot 5 | `screenshots/05-settings.png` |
| Small promo tile, 440 × 280 | `promo-small.png` |
| Marquee promo tile, 1400 × 560 | `promo-marquee.png` |

No promo video.

### Additional fields

- **Homepage URL:** https://clench.sethgholson.com/
- **Support URL:** https://github.com/sethgho/clench/issues
- **Mature content:** no

## Privacy

### Single purpose

```
Clench shows the text of the web page the user is on one word at a time, at a fixed point, so they can read it faster. It does this only when the user presses its toolbar button or keyboard shortcut.
```

### Permission justifications

**activeTab**

```
Gives the extension access to the current tab only at the moment the user presses the toolbar button or the keyboard shortcut. That is the page the user has asked to read. The extension requests no host permissions and cannot read any other tab.
```

**scripting**

```
Used once per press of the button, with chrome.scripting.executeScript, to run a function that is packaged in the extension. The function copies the page's HTML and adds the reader, an extension page in an iframe, over the page. When the tab is a PDF, whose text is not in the page's HTML, the function fetches the PDF again from the tab's own address instead. Pressing the button again or Esc removes it. No remote code is run.
```

**storage**

```
Saves the user's reader settings (theme, light or dark appearance, starting speed, word size, key bindings) in chrome.storage.local so they are kept between pages. Nothing about the pages the user reads is stored.
```

### Remote code

**No, I am not using remote code.** All JavaScript and the WebAssembly
engine are inside the package. The extension page's content security policy
is `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; base-uri 'none'`.

### Data usage

Tick **Website content** and nothing else. The extension reads the text of
the page the user asks it to read. It handles that text in the browser and
neither stores nor transmits it. (For a PDF it downloads the file again from
the site the tab is on; nothing is sent to anyone else.)

Tick all three certifications: no sale or transfer of user data to third
parties, no use or transfer for purposes unrelated to the single purpose,
and no use or transfer for creditworthiness or lending.

### Privacy policy URL

https://clench.sethgholson.com/privacy/

## Distribution

- **Payments:** free of charge
- **Visibility:** Public
- **Regions:** All regions

## Test instructions

No account or setup is needed. If the field is filled in:

```
Open any article, for example https://en.wikipedia.org/wiki/Speed_reading. Click the clench toolbar button or press Alt+Shift+R. Press Return for "Read now", then hold Space to read. Esc closes the reader. A PDF works the same way, for example https://arxiv.org/pdf/1706.03762. No sign-in is needed, and the extension talks to no server: its only request is for the PDF in the tab, to the site the tab is on.
```
