const C3 = globalThis.C3;

// Must match domSide.js.
const DOM_COMPONENT_ID = "gamavas-pass";
const DEFAULT_ISSUER = "https://gamavas.fun/api/auth";
/** Loading waits this long at most for the Gamavas script to say who's signed in. */
const START_TIMEOUT_MS = 10_000;

export class GamavasPassError extends Error {
  name = "GamavasPassError";
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/**
 * The Gamavas Passport object. Actions call the methods below; scripts can too, through
 * `runtime.objects.GamavasPass.getFirstInstance()`. They return promises and throw GamavasPassError
 * like the JS SDK. The work happens in the page (domSide.js), as the game may run in a worker.
 */
C3.Plugins.Gamavas_Pass.Instance = class GamavasPassInstance extends globalThis.ISDKInstanceBase {
  #options;
  #waiters = new Map();
  #nextId = 0;
  #ready = false;

  // Read by the conditions and expressions.
  _player = null;
  _progress = null;
  _achievements = [];
  _owned = false;
  _items = [];
  _lastItem = { key: "", quantity: 0 };
  _unlocked = { key: "", name: "", xpAwarded: 0, newlyUnlocked: false };
  _error = { action: "", code: "", message: "" };
  _accessToken = "";

  constructor() {
    super({ domComponentId: DOM_COMPONENT_ID });
    const props = this._getInitProperties() || [];
    this.#options = {
      clientId: String(props[0] ?? "").trim(),
      test: Boolean(props[1]),
      analytics: props[2] !== false,
      issuer: (String(props[3] ?? "").trim() || DEFAULT_ISSUER).replace(/\/+$/, ""),
    };
    this._addDOMMessageHandlers([
      ["reply", (e) => this.#onReply(e)],
      ["player", (e) => this.#setPlayer(e.player)],
    ]);
    if (!this.#options.clientId) {
      console.warn("[Gamavas Passport] Set the Gamavas Passport object's Client ID property.");
      this.#ready = true;
      return;
    }
    // Who's signed in is known before the first layout starts.
    this.runtime.sdk.addLoadPromise(this.#start());
  }

  async #start() {
    let timer;
    try {
      const started = await Promise.race([
        this._postToDOMAsync("init", this.#options),
        new Promise((resolve) => {
          timer = setTimeout(resolve, START_TIMEOUT_MS, null);
        }),
      ]);
      if (started) {
        if (started.error) console.warn(`[Gamavas Passport] ${started.error}`);
        this.#setPlayer(started.player);
      }
    } catch (e) {
      console.warn("[Gamavas Passport] Couldn't start.", e);
    }
    clearTimeout(timer);
    this.#ready = true;
  }

  #setPlayer(next) {
    const player = next ?? null;
    const before = this._player;
    this._player = player;
    if ((before?.id ?? null) === (player?.id ?? null)) return;
    if (before) {
      this._accessToken = "";
      this._progress = null;
      this._achievements = [];
      this._items = [];
      this._owned = false;
    }
    // Nothing listens while the game is loading: "Is signed in" covers it.
    if (!this.#ready) return;
    if (before && player) this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnSignedOut);
    this._trigger(
      player ? C3.Plugins.Gamavas_Pass.Cnds.OnSignedIn : C3.Plugins.Gamavas_Pass.Cnds.OnSignedOut,
    );
  }

  #call(method, args = []) {
    if (!this.#options.clientId)
      return Promise.reject(
        new GamavasPassError(
          "no_client_id",
          "Set the Gamavas Passport object's Client ID property.",
        ),
      );
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      this.#waiters.set(id, { resolve, reject });
      // In DOM mode this runs inside the click, so the popup is allowed everywhere.
      this._postToDOMMaybeSync("call", { id, method, args });
    });
  }

  #onReply(e) {
    const waiter = this.#waiters.get(e.id);
    if (!waiter) return;
    this.#waiters.delete(e.id);
    if (e.ok) waiter.resolve(e.data ?? null);
    else waiter.reject(new GamavasPassError(e.code || "error", e.message || ""));
  }

  /** The signed-in player, remembered between visits: { id, handle, displayName, avatarUrl, email }. */
  get player() {
    return this._player ? { ...this._player } : null;
  }

  get isSignedIn() {
    return this._player !== null;
  }

  async signIn({ email = false } = {}) {
    const player = await this.#call("signIn", [{ email: Boolean(email) }]);
    this.#setPlayer(player);
    return player;
  }

  async signOut() {
    await this.#call("signOut");
    this.#setPlayer(null);
  }

  async unlock(key, { notify = true } = {}) {
    const result = await this.#call("unlock", [String(key), { notify: Boolean(notify) }]);
    this._unlocked = {
      key: result?.achievement?.key ?? String(key),
      name: result?.achievement?.name ?? "",
      xpAwarded: Number(result?.xpAwarded) || 0,
      newlyUnlocked: Boolean(result?.newlyUnlocked),
    };
    const found = this._achievements.find((a) => a.key === this._unlocked.key);
    if (found && !found.unlocked) {
      found.unlocked = true;
      found.unlockedAt = new Date().toISOString();
    } else if (!found) {
      this._achievements.push({
        key: this._unlocked.key,
        name: this._unlocked.name,
        description: "",
        iconUrl: result?.achievement?.iconUrl ?? null,
        xp: this._unlocked.xpAwarded,
        unlocked: true,
        unlockedAt: new Date().toISOString(),
      });
    }
    return result;
  }

  async achievements() {
    const list = await this.#call("achievements");
    this._achievements = Array.isArray(list) ? list : [];
    return this._achievements.map((a) => ({ ...a }));
  }

  async progress() {
    this._progress = await this.#call("progress");
    return { ...this._progress };
  }

  async owns() {
    this._owned = Boolean(await this.#call("owns"));
    return this._owned;
  }

  async purchase() {
    const bought = Boolean(await this.#call("purchase"));
    if (bought) this._owned = true;
    return bought;
  }

  /** Your game's items, with what the player holds. */
  async items() {
    const list = await this.#call("items");
    this._items = Array.isArray(list) ? list : [];
    return this._items.map((i) => ({ ...i }));
  }

  #held(key, quantity) {
    const found = this._items.find((i) => i.key === key);
    if (found) {
      found.quantity = quantity;
      found.owned = quantity > 0;
    }
    this._lastItem = { key, quantity };
  }

  /**
   * Opens Gamavas's checkout for an item (Gamavas shows the price and asks the player to confirm).
   * Resolves true once the player has it, false if they closed the checkout.
   */
  async buy(key, { quantity = 1 } = {}) {
    const bought = Boolean(
      await this.#call("buy", [String(key), { quantity: Number(quantity) || 1 }]),
    );
    if (bought) {
      // Read back what they hold now: a consumable stacks on what they had.
      await this.items().catch(() => {});
      const held = this._items.find((i) => i.key === String(key))?.quantity ?? 1;
      this.#held(String(key), held);
    }
    return bought;
  }

  /** Uses up some of a consumable the player holds. Resolves with how many are left. */
  async consume(key, quantity = 1) {
    const left = Number(await this.#call("consume", [String(key), Number(quantity) || 1])) || 0;
    this.#held(String(key), left);
    return left;
  }

  /**
   * The player's access token, refreshed when needed: send it to your own server, which asks
   * Gamavas who it belongs to (@gamavas/pass-server's verifyPlayer). Throws signed_out if no one is.
   */
  async getAccessToken() {
    const token = await this.#call("getAccessToken");
    if (typeof token !== "string" || !token)
      throw new GamavasPassError("signed_out", "Sign the player in first.");
    this._accessToken = token;
    return token;
  }

  /** For actions: run one, fire "On error" if it fails. Returns { value }, or null if it failed. */
  async _act(action, work) {
    try {
      return { value: await work() };
    } catch (e) {
      this._error = {
        action,
        code: e?.code || "error",
        message: e?.message || String(e),
      };
      this._trigger(C3.Plugins.Gamavas_Pass.Cnds.OnError);
      return null;
    }
  }

  _release() {
    for (const waiter of this.#waiters.values())
      waiter.reject(new GamavasPassError("released", "The Gamavas Passport object was released."));
    this.#waiters.clear();
    super._release();
  }

  _saveToJson() {
    // Nothing to save: the player is remembered by the Gamavas script.
    return {};
  }

  _loadFromJson(_o) {}
};
