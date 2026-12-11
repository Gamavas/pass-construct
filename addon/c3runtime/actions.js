const C3 = globalThis.C3;

// Each action finishes when the work does, so "Wait for previous actions to complete" works, and
// fires its trigger, or "On error".
C3.Plugins.Gamavas_Pass.Acts = {
  async SignIn(askEmail) {
    // "On signed in" fires from the player change.
    await this._act("sign-in", () => this.signIn({ email: Boolean(askEmail) }));
  },
  async SignOut() {
    await this._act("sign-out", () => this.signOut());
  },
  async GetAccessToken() {
    if (await this._act("access-token", () => this.getAccessToken()))
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnAccessToken);
  },
  async LoadProgress() {
    if (await this._act("progress", () => this.progress()))
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnProgressLoaded);
  },

  async Unlock(key, showNotice) {
    if (await this._act("unlock", () => this.unlock(key, { notify: Boolean(showNotice) }))) {
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnUnlocked);
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnAnyUnlocked);
    }
  },
  async LoadAchievements() {
    if (await this._act("achievements", () => this.achievements()))
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnAchievementsLoaded);
  },

  async CheckOwnership() {
    if (await this._act("ownership", () => this.owns()))
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnOwnershipChecked);
  },
  async LoadItems() {
    if (await this._act("items", () => this.items()))
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnItemsLoaded);
  },
  async BuyItem(key, quantity) {
    const done = await this._act("buy-item", () => this.buy(key, { quantity }));
    if (!done) return;
    this._trigger(
      done.value
        ? C3.Plugins.Gamavas_Pass.Cnds.OnItemBought
        : C3.Plugins.Gamavas_Pass.Cnds.OnItemPurchaseCancelled,
    );
  },
  async ConsumeItem(key, quantity) {
    if (await this._act("consume-item", () => this.consume(key, quantity)))
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnItemConsumed);
  },
  async Purchase() {
    const done = await this._act("purchase", () => this.purchase());
    if (!done) return;
    this._trigger(
      done.value
        ? C3.Plugins.Gamavas_Pass.Cnds.OnPurchased
        : C3.Plugins.Gamavas_Pass.Cnds.OnPurchaseCancelled,
    );
  },
};
