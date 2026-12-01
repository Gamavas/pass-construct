const C3 = globalThis.C3;

/** Matches the "action" combo of "On error" in aces.json, in order. */
const ERROR_ACTIONS = [
  "any",
  "sign-in",
  "sign-out",
  "unlock",
  "achievements",
  "progress",
  "ownership",
  "purchase",
  "access-token",
];

const sameKey = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

C3.Plugins.Gamavas_Pass.Cnds = {
  IsSignedIn() {
    return this._player !== null;
  },
  OnSignedIn() {
    return true;
  },
  OnSignedOut() {
    return true;
  },
  OnProgressLoaded() {
    return true;
  },
  OnAccessToken() {
    return true;
  },

  HasAchievement(key) {
    return this._achievements.some((a) => a.unlocked && sameKey(a.key, key));
  },
  OnUnlocked(key) {
    return sameKey(this._unlocked.key, key);
  },
  OnAnyUnlocked() {
    return true;
  },
  OnAchievementsLoaded() {
    return true;
  },

  OwnsGame() {
    return this._owned;
  },
  OnOwnershipChecked() {
    return true;
  },
  OnPurchased() {
    return true;
  },
  OnPurchaseCancelled() {
    return true;
  },

  OnError(action) {
    const which = ERROR_ACTIONS[action] ?? "any";
    return which === "any" || which === this._error.action;
  },
};
