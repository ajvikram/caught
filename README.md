# Caught

You click "Reject all". Caught shows which trackers the site calls anyway, and can block them.

![On a made-up news site, someone clicks "Reject all". Caught's card says: "You said no. news.example still called 4 trackers." One click blocks them.](store/demo.gif)

**[Install for Microsoft Edge](https://microsoftedge.microsoft.com/addons/detail/llikncceflbbbkecnicjhmhomknlifne)** or [try it in another browser](#try-it).

It also shows what an AI agent did in your browser: the sites it opened, the buttons it pressed, the forms it filled in, and the cookies it accepted for you.

Everything stays on your device. There is no account, no server and no telemetry.

## What you see

After you reject cookies, a small card appears:

- **Red:** the site still called well-known trackers. You can share the result as a picture.
- **Amber:** it called them, but passed on your No, or it called only its own company's tracker.
- **Green:** no well-known tracker was called.

## Blocking

Choose **Block trackers here** on the red card or in the Caught popup. From then on the browser refuses every call from that site to the trackers Caught knows. Choose **Stop blocking here** in the popup to undo it. Other sites are not affected.

## How it counts

Requests already on their way when you click are ignored: only those that start more than two seconds later count. Caught keeps checking on the site's other pages.

A button such as "Reject and subscribe" or "Reject and manage cookies" is not counted as a No.

## Watching an AI agent

Open Caught and tap **Watch my agent** before you hand over the browser. Browsers that say they are automated are watched without the switch.

Caught records the names of fields, never what was typed.

For agents outside the browser, open **See all activity** and choose a file:

| Agent | File |
| --- | --- |
| iPhone apps such as ChatGPT or Claude | Settings, Privacy & Security, App Privacy Report, share button |
| Claude Code | a `.jsonl` file in `~/.claude/projects` |

The file is read on the page and is not uploaded or saved.

## Try it

**Edge:** install it from the [Edge Add-ons store](https://microsoftedge.microsoft.com/addons/detail/llikncceflbbbkecnicjhmhomknlifne).

**Chrome, Brave:** open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick the `extension` folder.

**Firefox:** open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and pick `extension/manifest.json`.

**iPhone:** open `ios/Caught/Caught.xcodeproj` in Xcode, choose your team under Signing, change the bundle identifier to your own and run it on your phone. Then turn Caught on in Settings, Apps, Safari, Extensions, and allow it on all websites.

**Android:** Firefox for Android needs a signed add-on, so this waits for a release on addons.mozilla.org.

## What it cannot tell you

- A call after your No is not proof that a law was broken. Some calls are allowed, and the answer can depend on where you are.
- Caught knows about 40 companies. A site can use others, or hide a tracker behind its own address.
- Blocking covers the site itself. Embedded content from other sites, such as some ad frames, can still call trackers.
- Blocking does not delete cookies that trackers set earlier.
- An ad blocker may stop a request that Caught lists. The site still tried.
- The add-on cannot see inside other apps on your phone. Apple's report lists the addresses they contacted, not what was sent.
- A web page cannot tell a person from an agent, so while the switch is on your own clicks are listed too.

## Privacy

Nothing leaves your device. See [PRIVACY.md](PRIVACY.md).

## Tests

```bash
npm test
```

The browser tests need [playwright-core](https://www.npmjs.com/package/playwright-core) and use made-up sites:

```bash
PLAYWRIGHT=/path/to/playwright-core/index.mjs npm run test:browser
```

`npm run package` writes the store files for Chrome (also used for Edge) and Firefox to `dist/`.

## License

[MIT](LICENSE)
