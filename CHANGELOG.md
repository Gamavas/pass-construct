# Changelog

## 0.2.0 (2026-12-01)

- **Get access token** action, **On access token** trigger and `AccessToken` expression (and `getAccessToken()` for scripts): the player's access token for your own server to verify with `@gamavas/pass-server`. **On error** gains "get access token".

## 0.1.0 (2026-12-01)

First release, for Construct 3 web exports (addon SDK v2, r401 or later).

- Sign in with Gamavas in a popup: **Sign in**, **Sign out**, **Is signed in**, **On signed in / out**, and the player's ID, handle, name, picture and (if shared) email.
- Achievements and XP: **Unlock achievement** (with the "Achievement unlocked" notice), **Load achievements**, **Load progress**.
- Paid games: **Check ownership** and **Purchase** (card or purchased coins), with a **Test mode** property.
- **On error** for each action, with `ErrorCode` and `ErrorMessage`.
- Works when the game runs in a Web Worker. The Gamavas script is bundled.
- Play time for your app's analytics (turn off with the **Analytics** property).
