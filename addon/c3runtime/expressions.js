const C3 = globalThis.C3;

const text = (value) => (value === null || value === undefined ? "" : String(value));
const num = (value) => Number(value) || 0;

function at(inst, index) {
  return inst._achievements[Math.floor(num(index))] ?? null;
}

function item(inst, index) {
  return inst._items[Math.floor(num(index))] ?? null;
}

C3.Plugins.Gamavas_Pass.Exps = {
  PlayerID() {
    return text(this._player?.id);
  },
  PlayerHandle() {
    return text(this._player?.handle);
  },
  PlayerName() {
    return text(this._player?.displayName);
  },
  PlayerAvatarURL() {
    return text(this._player?.avatarUrl);
  },
  PlayerEmail() {
    return text(this._player?.email);
  },
  AccessToken() {
    return this._accessToken;
  },
  Level() {
    return num(this._progress?.level);
  },
  XP() {
    return num(this._progress?.xp);
  },
  LevelTitle() {
    return text(this._progress?.title);
  },
  XPToNextLevel() {
    return num(this._progress?.toNextLevel);
  },

  UnlockedKey() {
    return this._unlocked.key;
  },
  UnlockedName() {
    return this._unlocked.name;
  },
  UnlockedXP() {
    return this._unlocked.xpAwarded;
  },
  UnlockWasNew() {
    return this._unlocked.newlyUnlocked ? 1 : 0;
  },
  AchievementCount() {
    return this._achievements.length;
  },
  AchievementKey(index) {
    return text(at(this, index)?.key);
  },
  AchievementName(index) {
    return text(at(this, index)?.name);
  },
  AchievementDescription(index) {
    return text(at(this, index)?.description);
  },
  AchievementIconURL(index) {
    return text(at(this, index)?.iconUrl);
  },
  AchievementXP(index) {
    return num(at(this, index)?.xp);
  },
  AchievementUnlocked(index) {
    return at(this, index)?.unlocked ? 1 : 0;
  },
  AchievementsJSON() {
    return JSON.stringify(this._achievements);
  },

  ItemQuantity(key) {
    const found = this._items.find(
      (i) => String(i.key).toLowerCase() === String(key).toLowerCase(),
    );
    return num(found?.quantity);
  },
  ItemCount() {
    return this._items.length;
  },
  ItemKey(index) {
    return text(item(this, index)?.key);
  },
  ItemName(index) {
    return text(item(this, index)?.name);
  },
  ItemPrice(index) {
    return num(item(this, index)?.priceGams);
  },
  ItemHeld(index) {
    return num(item(this, index)?.quantity);
  },
  LastItemKey() {
    return this._lastItem.key;
  },
  LastItemQuantity() {
    return this._lastItem.quantity;
  },
  ItemsJSON() {
    return JSON.stringify(this._items);
  },

  ErrorCode() {
    return this._error.code;
  },
  ErrorMessage() {
    return this._error.message;
  },
  ErrorAction() {
    return this._error.action;
  },
};
