# Store listing

## Name

Caught: Trackers After "Reject All"

## Short description

See and block the trackers a site still calls after you click "Reject all", and see what AI agents do in your browser.

## Full description

You click "Reject all" on a cookie banner. Then what?

Caught watches what the site does next and tells you in plain words:

- Red: the site still called well-known trackers. Caught names them.
- Amber: it called them, but passed on your No, or it called only its own company's tracker.
- Green: no well-known tracker was called.

Block them with one click, only on that site. Undo it any time.

Letting an AI agent use your browser? Turn on "Watch my agent" first. Afterwards you get a list of the sites it opened, the buttons it pressed, the form fields it filled in and the cookies it accepted for you. Field names only: what was typed is never recorded. If the browser itself reports that it is automated, Caught records without the switch.

Everything stays on your device. No account, no server, no analytics.

Good to know: Caught knows about 40 tracking companies, so green does not mean a site has no trackers at all. A call after your No is not proof that a law was broken. Blocking covers the site itself, not content embedded from other sites.

## Category

Chrome: Privacy & Security. Firefox: Privacy & Security.

## Chrome: single purpose

Show people what happens in their browser against or beyond their choice: trackers called after they reject cookies, with the option to block them, and actions an AI agent takes for them.

## Chrome: why each permission is needed

- **storage:** keeps the results, the list of blocked sites and the agent activity on the device.
- **declarativeNetRequest:** blocks known trackers on the sites the user chooses. Without that choice no rule exists.
- **Access to all websites (content script):** cookie banners can appear on any site. The script notices a click on a reject button and compares the page's requests with a built-in tracker list.
- **Remote code:** none. All code is in the package.

## Chrome: data use

Local handling must be declared too. Tick **Web history**, **User activity** and **Website content** (the names of buttons and form fields come from the page). Nothing is sent, sold, or used for anything other than the purpose above.

## Firefox

- Data collection: none (declared in the manifest).
- Source code: the package is the source. It is not minified or generated.

## Note for reviewers

1. Open any site with a cookie banner that has a reject button and click it.
2. A card appears at the bottom left. It gives a result after about 10 seconds.
3. On a red card, choose "Block trackers here". Open the add-on's popup and choose "Stop blocking here" to undo it.
4. In the popup choose "Watch my agent", click around on a site, then choose "See all activity".

## Pictures

`1-caught.png`, `2-blocked.png`, `3-activity.png` and `4-agent.png` (1280x800), and `promo-440x280.png`. They show the real add-on on made-up sites.
