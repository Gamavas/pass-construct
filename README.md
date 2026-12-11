# Gamavas Passport for Construct 3

Sign in with Gamavas for Construct 3 games: player accounts, achievements and XP that carry across games, and selling your game.

For Construct 3 r401 or later, web exports (including Gamavas, itch.io and your own site). NW.js, Windows WebView2 and mobile exports aren't supported yet.

## Install

Download `gamavas-pass-<version>.c3addon` from [Releases](https://github.com/Gamavas/pass-construct/releases) and drag it into Construct, or use **Menu → View → Addon manager → Install new addon**. Then add the **Gamavas Passport** object to your project (it's under **Web**).

## 1. Connect your game

At [creators.gamavas.fun](https://creators.gamavas.fun), connect your game listing. You get a client ID. It's public, so it's fine to put in your game. Copy it into the Gamavas Passport object's **Client ID** property.

Under **Where sign-in returns**, add the exact page your game runs on, e.g. `https://your-game.example/`. To test in Construct's preview, also add the preview page's address as it appears in the browser, without anything after `?` or `#`.

The addon brings the Gamavas script with it. There's nothing to add to your page.

## 2. Sign players in

| Event | Action |
|---|---|
| Button: On clicked | GamavasPass: **Sign in** |
| GamavasPass: **On signed in** | Text: Set text to `"Hi @" & GamavasPass.PlayerHandle` |
| GamavasPass: **On sign-in error** | Text: Set text to `GamavasPass.ErrorCode` |

Use **Sign in** from a click or touch: browsers only open popups then. If the popup is blocked anyway, the page goes to Gamavas and back, and the player is signed in when the game loads again.

Players stay signed in between visits. Gamavas Passport knows who's signed in before your first layout starts, so check **Is signed in** on start of layout.

The player: `PlayerID` (their Gamavas ID, the same in every game), `PlayerHandle`, `PlayerName`, `PlayerAvatarURL`, and `PlayerEmail` if you used **Sign in** with **Ask for email** and the player agreed to share it.

When a player closes the popup, **On sign-in error** fires with `ErrorCode` `popup_closed`. If they decline, the code is `access_denied`.

## 3. Achievements and XP

Add achievements to your app in Gamavas Creators, then:

| Event | Action |
|---|---|
| Player wins | GamavasPass: **Unlock achievement** `"first-win"` |
| GamavasPass: **On achievement "first-win" unlocked** | (`UnlockWasNew`, `UnlockedXP`) |

The first time, a small "Achievement unlocked" notice shows (turn off with **Show notice**). Unlocking again is harmless. Achievements marked **server** in the portal can only be unlocked from your server, with your secret key.

**Load achievements**, then **On achievements loaded**: `AchievementCount`, and `AchievementKey(i)`, `AchievementName(i)`, `AchievementDescription(i)`, `AchievementIconURL(i)`, `AchievementXP(i)`, `AchievementUnlocked(i)` for `i` from 0 (use **Repeat** `AchievementCount` times with `loopindex`). `AchievementsJSON` gives all of them for the JSON object. **Has achievement** tests one key.

**Load progress**, then **On progress loaded**: `Level`, `XP`, `LevelTitle`, `XPToNextLevel`.

## 4. Paid games

Set a price on your app's **Store** page in Gamavas Creators, then:

| Event | Action |
|---|---|
| On start of layout, **Is signed in** | GamavasPass: **Check ownership** |
| GamavasPass: **On ownership checked**, **Owns game** | Go to layout "Game" |
| Buy button: On clicked | GamavasPass: **Purchase** |
| GamavasPass: **On purchased** | Go to layout "Game" |

**Purchase** opens Gamavas's checkout in a popup (use it from a click). Players pay with Gams, and you get 90% of the price. It finishes when the player owns the game (**On purchased**) or closes the checkout (**On purchase cancelled**).

Turn on **Test mode** to make free test purchases as yourself and the testers you add in Gamavas Creators. Turn it off before you ship.

## 5. Items

Sell items inside your game for Gams: skins, upgrades, potions. Define them on your app's **Items** page in [Gamavas Creators](https://creators.gamavas.fun). Gamavas shows the price and asks the player to confirm, so your game never takes Gams itself. You keep 90%.

- **Buy item** (key, quantity) opens Gamavas's checkout from a click or touch, then **On item bought** or **On item purchase cancelled**.
- **Load items**, then **On items loaded**: read `ItemQuantity("potion")`, **Has item**, or `ItemCount` and `ItemKey(index)`, `ItemName(index)`, `ItemPrice(index)`, `ItemHeld(index)`.
- **Use item** (key, quantity) uses up a consumable, then **On item used** with `LastItemQuantity`. Using more than the player holds fires **On error** with `conflict`.
- Scripts: `await inst.buy("potion", { quantity: 5 })`, `await inst.items()`, `await inst.consume("potion")`.

**Permanent** items are owned once; **consumable** ones stack (up to 99 per purchase) and your game uses them up. In test mode, items are free for you and your testers, in a separate test inventory. See [Selling items](https://docs.gamavas.fun/pass/items).

## Errors

**On error** fires when an action fails. Pick which action, or **any**. `ErrorCode` is one of:

- `popup_closed` or `access_denied` when signing in
- `popup_blocked`
- `signed_out` (sign the player in first)
- `forbidden`, `not_found` or `rate_limited`
- `network`

`ErrorMessage` explains it in words, and `ErrorAction` names the action.

## Properties

| Property | |
|---|---|
| Client ID | From creators.gamavas.fun. |
| Test mode | Free test purchases for you and your testers. Off before you ship. |
| Analytics | Play time for your app's Analytics page while a signed-in player has the game open. Never earns XP. On by default. |
| Server | Leave empty. Only for testing against another Gamavas, e.g. `https://staging.gamavas.fun/api/auth`. |

## Scripting

Scripts can use the same features, with the JS SDK's results:

```js
const pass = runtime.objects.GamavasPass.getFirstInstance();
pass.player;                               // { id, handle, displayName, avatarUrl, email } or null
const player = await pass.signIn();        // from a click; throws GamavasPassError (e.code)
await pass.unlock("first-win");            // { newlyUnlocked, xpAwarded, achievement }
const list = await pass.achievements();
const me = await pass.progress();          // { xp, level, title, toNextLevel }
if (!(await pass.owns())) await pass.purchase();
```

## Your server

If your game has a server, use **Get access token**, then on **On access token** send `GamavasPass.AccessToken` to it (with the AJAX object, for example). In scripts: `await pass.getAccessToken()`. Send it to your own server, which asks Gamavas who it belongs to with `@gamavas/pass-server`'s `verifyPlayer`. Never trust a player ID your game sends.

## License

MIT. See [LICENSE.md](LICENSE.md).

## Developing this addon

The source lives in the Gamavas monorepo under `sdks/construct`; this repository only gets releases.

- `addon/` is the addon. In Construct's developer mode, you can load it from a local server.
- `addon/pass.js` is a copy of `apps/www/public/sdk/pass.js`.
- `bun sdks/construct/scripts/pack.ts` refreshes that copy and builds `dist/gamavas-pass-<version>.c3addon`.
- `bun test sdks/construct` runs the tests against stand-ins for Construct's addon SDK, without Construct.
