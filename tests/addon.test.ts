// Tests for the Construct addon without Construct: stand-ins for the runtime and editor APIs it
// uses (from Scirra's addon SDK v2), a fake Gamavas script, and checks that the addon's files agree.
// Messages between the runtime and the page go through structuredClone, as they would in worker mode.
import { beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// biome-ignore lint/suspicious/noExplicitAny: stand-ins for Construct's untyped APIs.
type Any = any;

const ADDON = fileURLToPath(new URL("../addon/", import.meta.url));
const read = (path: string) => readFileSync(join(ADDON, path), "utf8");
const json = (path: string) => JSON.parse(read(path));

// ---------- Runtime stand-ins ----------

let current: { props: unknown[] | null; handler?: Any; instance?: Any } = { props: null };
let HandlerClass: Any;
const loads: Promise<unknown>[] = [];

class ISDKInstanceBase {
  runtime = { sdk: { addLoadPromise: (p: Promise<unknown>) => loads.push(p) } };
  fired: Any[] = [];
  domComponentId: string;
  messageHandlers = new Map<string, (data: unknown) => unknown>();
  constructor(opts: { domComponentId: string }) {
    this.domComponentId = opts?.domComponentId;
    current.instance = this;
  }
  _getInitProperties() {
    return current.props;
  }
  _addDOMMessageHandlers(list: [string, (data: unknown) => unknown][]) {
    for (const [name, fn] of list) this.messageHandlers.set(name, fn);
  }
  #handler() {
    return current.handler;
  }
  _postToDOMAsync(name: string, data: unknown) {
    const handler = this.#handler();
    return Promise.resolve()
      .then(() => handler.handlers.get(name)(structuredClone(data)))
      .then((r: unknown) => structuredClone(r));
  }
  // DOM mode: the page's handler runs inside the call.
  _postToDOMMaybeSync(name: string, data: unknown) {
    this.#handler().handlers.get(name)(structuredClone(data));
  }
  _trigger(method: Any) {
    this.fired.push(method);
  }
  _release() {}
}

class DOMHandler {
  componentId: string;
  handlers = new Map<string, (data: Any) => unknown>();
  instance: Any;
  constructor(_iRuntime: unknown, componentId: string) {
    this.componentId = componentId;
  }
  AddRuntimeMessageHandlers(list: [string, (data: Any) => unknown][]) {
    for (const [name, fn] of list) this.handlers.set(name, fn);
  }
  PostToRuntime(name: string, data: unknown) {
    const copy = structuredClone(data);
    queueMicrotask(() => this.instance.messageHandlers.get(name)(copy));
  }
}

// A page with a document that takes listeners and scripts.
const page = Object.assign(new EventTarget(), {
  scripts: [] as Any[],
  head: { appendChild: (el: Any) => page.scripts.push(el) },
  createElement: () => ({}) as Any,
});
const activation = { isActive: true };

const PLAYER = {
  id: "u1",
  handle: "ace",
  displayName: "Ace",
  avatarUrl: "https://media.gamavas.fun/a.png",
  email: null,
};
const OTHER = { ...PLAYER, id: "u2", handle: "bee", displayName: "Bee" };
const ACHIEVEMENTS = [
  {
    key: "first-win",
    name: "First win",
    description: "Win once",
    iconUrl: null,
    xp: 50,
    unlocked: false,
    unlockedAt: null,
  },
  {
    key: "speedy",
    name: "Speedy",
    description: "Under a minute",
    iconUrl: "https://media.gamavas.fun/s.png",
    xp: 100,
    unlocked: true,
    unlockedAt: "2026-11-01T00:00:00.000Z",
  },
];

const passError = (code: string, message: string) => Object.assign(new Error(message), { code });

type Behavior = {
  user?: Any;
  ready?: Promise<void>;
  signIn?: () => Promise<Any>;
  purchase?: () => Promise<boolean>;
  buy?: () => Promise<boolean>;
  owns?: boolean;
};

function fakeSdk(behavior: Behavior = {}) {
  const sdk = {
    created: [] as Any[],
    create(options: Any) {
      const listeners = new Set<(p: Any) => void>();
      let user = behavior.user ?? null;
      const inventory = [
        { key: "gold-sword", name: "Gold sword", priceGams: 500, kind: "permanent", quantity: 0 },
        { key: "potion", name: "Potion", priceGams: 50, kind: "consumable", quantity: 3 },
      ];
      const set = (next: Any) => {
        user = next;
        for (const l of listeners) l(next);
      };
      const calls: { method: string; args: Any[]; active: boolean }[] = [];
      const record = (method: string, args: Any[]) =>
        calls.push({ method, args, active: activation.isActive });
      const pass = {
        options,
        calls,
        set,
        get user() {
          return user;
        },
        ready: behavior.ready ?? Promise.resolve(),
        onChange: (l: (p: Any) => void) => listeners.add(l),
        signIn: async (...args: Any[]) => {
          record("signIn", args);
          if (behavior.signIn) return behavior.signIn();
          set(PLAYER);
          return PLAYER;
        },
        signOut: async (...args: Any[]) => {
          record("signOut", args);
          set(null);
        },
        unlock: async (key: string, opts: Any) => {
          record("unlock", [key, opts]);
          if (key === "server-only") throw passError("forbidden", "Unlock it from your server.");
          return { newlyUnlocked: true, xpAwarded: 50, achievement: { key, name: "First win" } };
        },
        achievements: async (...args: Any[]) => {
          record("achievements", args);
          return ACHIEVEMENTS;
        },
        progress: async (...args: Any[]) => {
          record("progress", args);
          return { id: "u1", handle: "ace", xp: 1250, level: 4, title: "Adept", toNextLevel: 250 };
        },
        owns: async (...args: Any[]) => {
          record("owns", args);
          return behavior.owns ?? false;
        },
        purchase: async (...args: Any[]) => {
          record("purchase", args);
          return behavior.purchase ? behavior.purchase() : true;
        },
        getAccessToken: async () => {
          record("getAccessToken", []);
          return user ? "token-1" : null;
        },
        items: async (...args: Any[]) => {
          record("items", args);
          return inventory.map((i) => ({ ...i }));
        },
        buy: async (key: string, opts: Any) => {
          record("buy", [key, opts]);
          if (behavior.buy) return behavior.buy();
          const found = inventory.find((i) => i.key === key);
          if (found) found.quantity += opts?.quantity ?? 1;
          return true;
        },
        consume: async (key: string, quantity: number) => {
          record("consume", [key, quantity]);
          const found = inventory.find((i) => i.key === key);
          if (!found || found.quantity < quantity)
            throw passError("conflict", "The player doesn't have that many.");
          found.quantity -= quantity;
          return found.quantity;
        },
      };
      sdk.created.push(pass);
      return pass;
    },
  };
  return sdk;
}

let C3: Any;
let Cnds: Any;
let Acts: Any;
let Exps: Any;

beforeAll(async () => {
  Object.assign(globalThis, {
    C3: { Plugins: {} },
    ISDKPluginBase: class {},
    ISDKObjectTypeBase: class {},
    ISDKInstanceBase,
    DOMHandler,
    RuntimeInterface: { AddDOMHandlerClass: (cls: Any) => (HandlerClass = cls) },
    document: page,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: { userActivation: activation },
    configurable: true,
    writable: true,
  });
  await import("../addon/c3runtime/domSide.js");
  await import("../addon/c3runtime/main.js");
  C3 = (globalThis as Any).C3;
  Cnds = C3.Plugins.Gamavas_Pass.Cnds;
  Acts = C3.Plugins.Gamavas_Pass.Acts;
  Exps = C3.Plugins.Gamavas_Pass.Exps;
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A page with the Gamavas script, and the object created with these properties. */
async function start(
  props: unknown[] | null = ["client-1", false, true, ""],
  behavior: Behavior = {},
) {
  const sdk = fakeSdk(behavior);
  (globalThis as Any).GamavasPass = sdk;
  activation.isActive = true;
  loads.length = 0;
  current = { props };
  current.handler = new HandlerClass({});
  const inst = new C3.Plugins.Gamavas_Pass.Instance();
  current.handler.instance = inst;
  await Promise.all(loads);
  await flush();
  const pass = sdk.created[0];
  return { inst, pass, sdk, handler: current.handler };
}

const fired = (inst: Any, name: string) => inst.fired.filter((m: Any) => m === Cnds[name]).length;

// ---------- Runtime ----------

describe("starting", () => {
  test("creates the Gamavas client from the properties and restores the player", async () => {
    const { inst, pass } = await start(["  client-1 ", true, false, ""], { user: PLAYER });
    expect(pass.options).toEqual({
      clientId: "client-1",
      issuer: "https://gamavas.fun/api/auth",
      analytics: false,
      test: true,
    });
    expect(Cnds.IsSignedIn.call(inst)).toBe(true);
    expect(Exps.PlayerHandle.call(inst)).toBe("ace");
    expect(Exps.PlayerName.call(inst)).toBe("Ace");
    expect(Exps.PlayerEmail.call(inst)).toBe("");
    // Nothing listens during loading.
    expect(inst.fired).toEqual([]);
    expect(inst.player).toEqual(PLAYER);
  });

  test("the Server property points at another Gamavas", async () => {
    const { pass } = await start(["c", false, true, "https://staging.gamavas.fun/api/auth/"]);
    expect(pass.options.issuer).toBe("https://staging.gamavas.fun/api/auth");
  });

  test("properties can be missing", async () => {
    const warn = console.warn;
    const warnings: unknown[] = [];
    console.warn = (...a: unknown[]) => warnings.push(a);
    try {
      const { inst, sdk } = await start(null);
      expect(sdk.created).toHaveLength(0);
      expect(warnings).toHaveLength(1);
      await Acts.SignIn.call(inst, false);
      expect(fired(inst, "OnError")).toBe(1);
      expect(Exps.ErrorCode.call(inst)).toBe("no_client_id");
      await expect(inst.owns()).rejects.toMatchObject({ code: "no_client_id" });
    } finally {
      console.warn = warn;
    }
  });

  test("a full-page sign-in finishes before the game starts", async () => {
    let finish!: () => void;
    const ready = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const sdk = fakeSdk({ ready });
    (globalThis as Any).GamavasPass = sdk;
    loads.length = 0;
    current = { props: ["c", false, true, ""] };
    current.handler = new HandlerClass({});
    const inst = new (C3.Plugins.Gamavas_Pass.Instance as Any)();
    current.handler.instance = inst;
    let loaded = false;
    void Promise.all(loads).then(() => {
      loaded = true;
    });
    await flush();
    expect(loaded).toBe(false);
    sdk.created[0].set(PLAYER);
    finish();
    await flush();
    expect(loaded).toBe(true);
    expect(Cnds.IsSignedIn.call(inst)).toBe(true);
    expect(inst.fired).toEqual([]);
  });

  test("without the bundled script, loads it from Gamavas", async () => {
    delete (globalThis as Any).GamavasPass;
    page.scripts.length = 0;
    loads.length = 0;
    current = { props: ["c", false, true, "https://staging.gamavas.fun/api/auth"] };
    current.handler = new HandlerClass({});
    const inst = new (C3.Plugins.Gamavas_Pass.Instance as Any)();
    current.handler.instance = inst;
    for (let i = 0; i < 100 && page.scripts.length === 0; i++)
      await new Promise((r) => setTimeout(r, 50));
    expect(page.scripts[0].src).toBe("https://staging.gamavas.fun/sdk/pass.js");
    const sdk = fakeSdk({ user: PLAYER });
    (globalThis as Any).GamavasPass = sdk;
    page.scripts[0].onload();
    await Promise.all(loads);
    expect(Cnds.IsSignedIn.call(inst)).toBe(true);
  }, 10_000);

  test("if the script can't load, actions fail instead of hanging", async () => {
    delete (globalThis as Any).GamavasPass;
    page.scripts.length = 0;
    loads.length = 0;
    current = { props: ["c", false, true, ""] };
    current.handler = new HandlerClass({});
    const inst = new (C3.Plugins.Gamavas_Pass.Instance as Any)();
    current.handler.instance = inst;
    for (let i = 0; i < 100 && page.scripts.length === 0; i++)
      await new Promise((r) => setTimeout(r, 50));
    const warn = console.warn;
    console.warn = () => {};
    try {
      page.scripts[0].onerror(new Error("offline"));
      await Promise.all(loads);
      await Acts.LoadProgress.call(inst);
      expect(Exps.ErrorCode.call(inst)).toBe("network");
      expect(Exps.ErrorAction.call(inst)).toBe("progress");
    } finally {
      console.warn = warn;
    }
  }, 10_000);
});

describe("signing in", () => {
  test("opens the popup inside the click and fires On signed in once", async () => {
    const { inst, pass } = await start();
    const done = Acts.SignIn.call(inst, true);
    // The page's handler ran inside the action, so the browser still counts the click.
    expect(pass.calls).toEqual([{ method: "signIn", args: [{ email: true }], active: true }]);
    await done;
    expect(fired(inst, "OnSignedIn")).toBe(1);
    expect(fired(inst, "OnError")).toBe(0);
    expect(Exps.PlayerID.call(inst)).toBe("u1");
    expect(Exps.PlayerAvatarURL.call(inst)).toBe(PLAYER.avatarUrl);
  });

  test("waits for the next click when the browser no longer counts this one", async () => {
    const { inst, pass } = await start();
    activation.isActive = false;
    const done = Acts.SignIn.call(inst, false);
    await flush();
    expect(pass.calls).toHaveLength(0);
    activation.isActive = true;
    page.dispatchEvent(new Event("pointerup"));
    await done;
    expect(pass.calls).toHaveLength(1);
    expect(fired(inst, "OnSignedIn")).toBe(1);
    // The listener was removed.
    page.dispatchEvent(new Event("pointerup"));
    await flush();
    expect(pass.calls).toHaveLength(1);
  });

  test("declining fires On error for sign-in", async () => {
    const { inst } = await start(undefined, {
      signIn: () => Promise.reject(passError("access_denied", "The player declined.")),
    });
    await Acts.SignIn.call(inst, false);
    expect(fired(inst, "OnSignedIn")).toBe(0);
    expect(fired(inst, "OnError")).toBe(1);
    expect(Exps.ErrorCode.call(inst)).toBe("access_denied");
    expect(Exps.ErrorMessage.call(inst)).toBe("The player declined.");
    expect(Exps.ErrorAction.call(inst)).toBe("sign-in");
    // "On any error", "On sign-in error", not "On purchase error".
    expect(Cnds.OnError.call(inst, 0)).toBe(true);
    expect(Cnds.OnError.call(inst, 1)).toBe(true);
    expect(Cnds.OnError.call(inst, 7)).toBe(false);
  });

  test("scripts get the error as a GamavasPassError", async () => {
    const { inst } = await start(undefined, {
      signIn: () => Promise.reject(passError("popup_closed", "Closed.")),
    });
    await expect(inst.signIn()).rejects.toMatchObject({
      name: "GamavasPassError",
      code: "popup_closed",
      message: "Closed.",
    });
  });

  test("a sign-in that finishes later (another tab, late popup) still fires", async () => {
    const { inst, pass } = await start();
    pass.set(PLAYER);
    await flush();
    expect(fired(inst, "OnSignedIn")).toBe(1);
    pass.set(OTHER);
    await flush();
    expect(fired(inst, "OnSignedOut")).toBe(1);
    expect(fired(inst, "OnSignedIn")).toBe(2);
    expect(Exps.PlayerHandle.call(inst)).toBe("bee");
  });

  test("signing out clears what was loaded for the player", async () => {
    const { inst } = await start(undefined, { user: PLAYER, owns: true });
    await Acts.LoadProgress.call(inst);
    await Acts.LoadAchievements.call(inst);
    await Acts.CheckOwnership.call(inst);
    await Acts.SignOut.call(inst);
    expect(fired(inst, "OnSignedOut")).toBe(1);
    expect(Cnds.IsSignedIn.call(inst)).toBe(false);
    expect(Exps.PlayerHandle.call(inst)).toBe("");
    expect(Exps.Level.call(inst)).toBe(0);
    expect(Exps.AchievementCount.call(inst)).toBe(0);
    expect(Cnds.OwnsGame.call(inst)).toBe(false);
    expect(inst.player).toBeNull();
  });
});

describe("achievements and progress", () => {
  test("unlock fires its triggers and fills the expressions", async () => {
    const { inst, pass } = await start(undefined, { user: PLAYER });
    await Acts.Unlock.call(inst, "first-win", false);
    expect(pass.calls.at(-1)).toMatchObject({
      method: "unlock",
      args: ["first-win", { notify: false }],
    });
    expect(fired(inst, "OnUnlocked")).toBe(1);
    expect(fired(inst, "OnAnyUnlocked")).toBe(1);
    expect(Cnds.OnUnlocked.call(inst, "FIRST-WIN")).toBe(true);
    expect(Cnds.OnUnlocked.call(inst, "speedy")).toBe(false);
    expect(Exps.UnlockedKey.call(inst)).toBe("first-win");
    expect(Exps.UnlockedName.call(inst)).toBe("First win");
    expect(Exps.UnlockedXP.call(inst)).toBe(50);
    expect(Exps.UnlockWasNew.call(inst)).toBe(1);
    expect(Cnds.HasAchievement.call(inst, "first-win")).toBe(true);
  });

  test("a refused unlock fires On error for unlock", async () => {
    const { inst } = await start(undefined, { user: PLAYER });
    await Acts.Unlock.call(inst, "server-only", true);
    expect(fired(inst, "OnUnlocked")).toBe(0);
    expect(Exps.ErrorCode.call(inst)).toBe("forbidden");
    expect(Cnds.OnError.call(inst, 3)).toBe(true);
  });

  test("the loaded list reads by index", async () => {
    const { inst } = await start(undefined, { user: PLAYER });
    await Acts.LoadAchievements.call(inst);
    expect(fired(inst, "OnAchievementsLoaded")).toBe(1);
    expect(Exps.AchievementCount.call(inst)).toBe(2);
    expect(Exps.AchievementKey.call(inst, 1)).toBe("speedy");
    expect(Exps.AchievementName.call(inst, 0)).toBe("First win");
    expect(Exps.AchievementDescription.call(inst, 1)).toBe("Under a minute");
    expect(Exps.AchievementIconURL.call(inst, 0)).toBe("");
    expect(Exps.AchievementIconURL.call(inst, 1)).toBe("https://media.gamavas.fun/s.png");
    expect(Exps.AchievementXP.call(inst, 1)).toBe(100);
    expect(Exps.AchievementUnlocked.call(inst, 0)).toBe(0);
    expect(Exps.AchievementUnlocked.call(inst, 1.7)).toBe(1);
    expect(Exps.AchievementKey.call(inst, 5)).toBe("");
    expect(Exps.AchievementXP.call(inst, -1)).toBe(0);
    expect(JSON.parse(Exps.AchievementsJSON.call(inst))).toEqual(ACHIEVEMENTS);
    expect(Cnds.HasAchievement.call(inst, "Speedy")).toBe(true);
    expect(Cnds.HasAchievement.call(inst, "first-win")).toBe(false);
    // Unlocking updates the loaded list.
    await Acts.Unlock.call(inst, "first-win", true);
    expect(Exps.AchievementUnlocked.call(inst, 0)).toBe(1);
    expect(Exps.AchievementCount.call(inst)).toBe(2);
  });

  test("progress", async () => {
    const { inst } = await start(undefined, { user: PLAYER });
    await Acts.LoadProgress.call(inst);
    expect(fired(inst, "OnProgressLoaded")).toBe(1);
    expect(Exps.Level.call(inst)).toBe(4);
    expect(Exps.XP.call(inst)).toBe(1250);
    expect(Exps.LevelTitle.call(inst)).toBe("Adept");
    expect(Exps.XPToNextLevel.call(inst)).toBe(250);
  });
});

describe("access token", () => {
  test("Get access token fills AccessToken and fires its trigger", async () => {
    const { inst, pass } = await start(undefined, { user: PLAYER });
    await Acts.GetAccessToken.call(inst);
    expect(pass.calls.at(-1)).toMatchObject({ method: "getAccessToken" });
    expect(fired(inst, "OnAccessToken")).toBe(1);
    expect(Exps.AccessToken.call(inst)).toBe("token-1");
    expect(await inst.getAccessToken()).toBe("token-1");
    // Signing out forgets it.
    await Acts.SignOut.call(inst);
    expect(Exps.AccessToken.call(inst)).toBe("");
  });

  test("signed out: On error for access-token, with signed_out", async () => {
    const { inst } = await start();
    await Acts.GetAccessToken.call(inst);
    expect(fired(inst, "OnAccessToken")).toBe(0);
    expect(Exps.ErrorCode.call(inst)).toBe("signed_out");
    expect(Exps.ErrorAction.call(inst)).toBe("access-token");
    expect(Cnds.OnError.call(inst, 8)).toBe(true);
    await expect(inst.getAccessToken()).rejects.toMatchObject({ code: "signed_out" });
  });
});

describe("store", () => {
  test("check ownership", async () => {
    const { inst } = await start(undefined, { user: PLAYER, owns: true });
    expect(Cnds.OwnsGame.call(inst)).toBe(false);
    await Acts.CheckOwnership.call(inst);
    expect(fired(inst, "OnOwnershipChecked")).toBe(1);
    expect(Cnds.OwnsGame.call(inst)).toBe(true);
  });

  test("buying opens the checkout inside the click and fires On purchased", async () => {
    const { inst, pass } = await start(undefined, { user: PLAYER });
    const done = Acts.Purchase.call(inst);
    expect(pass.calls).toEqual([{ method: "purchase", args: [], active: true }]);
    await done;
    expect(fired(inst, "OnPurchased")).toBe(1);
    expect(Cnds.OwnsGame.call(inst)).toBe(true);
  });

  test("closing the checkout fires On purchase cancelled", async () => {
    const { inst } = await start(undefined, { user: PLAYER, purchase: async () => false });
    await Acts.Purchase.call(inst);
    expect(fired(inst, "OnPurchaseCancelled")).toBe(1);
    expect(fired(inst, "OnPurchased")).toBe(0);
    expect(Cnds.OwnsGame.call(inst)).toBe(false);
  });

  test("a blocked checkout fires On error for purchase", async () => {
    const { inst } = await start(undefined, {
      user: PLAYER,
      purchase: () => Promise.reject(passError("popup_blocked", "Allow pop-ups to buy the game.")),
    });
    await Acts.Purchase.call(inst);
    expect(fired(inst, "OnPurchaseCancelled")).toBe(0);
    expect(Exps.ErrorCode.call(inst)).toBe("popup_blocked");
    expect(Cnds.OnError.call(inst, 7)).toBe(true);
    expect(Cnds.OnError.call(inst, 1)).toBe(false);
  });
});

describe("items", () => {
  test("load items fills the expressions and Has item", async () => {
    const { inst } = await start(undefined, { user: PLAYER });
    await Acts.LoadItems.call(inst);
    expect(fired(inst, "OnItemsLoaded")).toBe(1);
    expect(Exps.ItemCount.call(inst)).toBe(2);
    expect(Exps.ItemKey.call(inst, 1)).toBe("potion");
    expect(Exps.ItemPrice.call(inst, 0)).toBe(500);
    expect(Exps.ItemQuantity.call(inst, "POTION")).toBe(3);
    expect(Cnds.HasItem.call(inst, "potion")).toBe(true);
    expect(Cnds.HasItem.call(inst, "gold-sword")).toBe(false);
    expect(JSON.parse(Exps.ItemsJSON.call(inst))).toHaveLength(2);
  });

  test("buying an item opens the checkout inside the click and fires On item bought", async () => {
    const { inst, pass } = await start(undefined, { user: PLAYER });
    const done = Acts.BuyItem.call(inst, "potion", 5);
    expect(pass.calls[0]).toEqual({
      method: "buy",
      args: ["potion", { quantity: 5 }],
      active: true,
    });
    await done;
    expect(Cnds.OnItemBought.call(inst, "potion")).toBe(true);
    expect(fired(inst, "OnItemBought")).toBe(1);
    expect(Exps.LastItemKey.call(inst)).toBe("potion");
    expect(Exps.LastItemQuantity.call(inst)).toBe(8);
  });

  test("closing the item checkout fires On item purchase cancelled", async () => {
    const { inst } = await start(undefined, { user: PLAYER, buy: async () => false });
    await Acts.BuyItem.call(inst, "gold-sword", 1);
    expect(fired(inst, "OnItemPurchaseCancelled")).toBe(1);
    expect(fired(inst, "OnItemBought")).toBe(0);
  });

  test("using an item lowers the count; using too many fires On error for consume-item", async () => {
    const { inst } = await start(undefined, { user: PLAYER });
    await Acts.LoadItems.call(inst);
    await Acts.ConsumeItem.call(inst, "potion", 2);
    expect(fired(inst, "OnItemConsumed")).toBe(1);
    expect(Exps.LastItemQuantity.call(inst)).toBe(1);
    expect(Exps.ItemQuantity.call(inst, "potion")).toBe(1);
    await Acts.ConsumeItem.call(inst, "potion", 5);
    expect(Exps.ErrorCode.call(inst)).toBe("conflict");
    expect(Exps.ErrorAction.call(inst)).toBe("consume-item");
  });
});

describe("the page side", () => {
  test("only the Gamavas client's own methods can be called", async () => {
    const { handler, pass } = await start();
    const replies: Any[] = [];
    handler.PostToRuntime = (name: string, data: Any) => replies.push({ name, data });
    handler.handlers.get("call")({ id: 9, method: "constructor", args: [] });
    handler.handlers.get("call")({ id: 10, method: "signInWithRedirect", args: [] });
    await flush();
    expect(replies.map((r) => r.data.code)).toEqual(["bad_request", "bad_request"]);
    expect(pass.calls).toHaveLength(0);
  });

  test("a thrown error comes back as a reply", async () => {
    const { handler, pass } = await start();
    pass.owns = () => {
      throw passError("signed_out", "Sign in first.");
    };
    const replies: Any[] = [];
    handler.PostToRuntime = (name: string, data: Any) => replies.push({ name, data });
    handler.handlers.get("call")({ id: 3, method: "owns", args: [] });
    await flush();
    expect(replies).toEqual([
      { name: "reply", data: { id: 3, ok: false, code: "signed_out", message: "Sign in first." } },
    ]);
  });

  test("both sides use the same component ID", async () => {
    const { inst, handler } = await start();
    expect(inst.domComponentId).toBe("gamavas-pass");
    expect(handler.componentId).toBe("gamavas-pass");
  });

  test("calls still waiting when the object goes away are rejected", async () => {
    const { inst } = await start(undefined, { purchase: () => new Promise(() => {}) });
    const waiting = inst.purchase();
    inst._release();
    await expect(waiting).rejects.toMatchObject({ code: "released" });
  });
});

// ---------- The addon's files ----------

const aces = json("aces.json");
const lang = json("lang/en-US.json");
const addon = json("addon.json");
const strings = lang.text.plugins[addon.id.toLowerCase()];

function* allAces() {
  for (const [category, kinds] of Object.entries<Any>(aces))
    for (const kind of ["conditions", "actions", "expressions"])
      for (const ace of kinds[kind] ?? []) yield { category, kind, ace };
}

describe("addon files", () => {
  test("every file is listed in addon.json, and every listed file exists", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else files.push(relative(ADDON, path).split("\\").join("/"));
      }
    };
    walk(ADDON);
    expect(files.sort()).toEqual([...addon["file-list"]].sort());
  });

  test("addon.json", () => {
    expect(addon["sdk-version"]).toBe(2);
    expect(addon.type).toBe("plugin");
    expect(addon.id).toBe("Gamavas_Pass");
    expect(addon.version).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
    expect(addon["editor-scripts"]).toEqual(["plugin.js", "type.js", "instance.js"]);
  });

  test("main.js imports every runtime script except the page's", () => {
    const imported = [...read("c3runtime/main.js").matchAll(/import "\.\/(.+?)";/g)].map(
      (m) => `c3runtime/${m[1]}`,
    );
    const runtime = addon["file-list"].filter(
      (f: string) =>
        f.startsWith("c3runtime/") && f !== "c3runtime/main.js" && f !== "c3runtime/domSide.js",
    );
    expect(imported.sort()).toEqual(runtime.sort());
  });

  test("the bundled Gamavas script is the current one", () => {
    const live = readFileSync(
      fileURLToPath(new URL("../../../apps/www/public/sdk/pass.js", import.meta.url)),
      "utf8",
    );
    expect(read("pass.js") === live).toBe(true);
  });

  test("every ACE has a runtime method, and every runtime method an ACE", () => {
    const declared = { conditions: new Set(), actions: new Set(), expressions: new Set() } as Any;
    for (const { kind, ace } of allAces()) {
      const name = kind === "expressions" ? ace.expressionName : ace.scriptName;
      declared[kind].add(name);
      const table = { conditions: Cnds, actions: Acts, expressions: Exps }[kind] as Any;
      expect(typeof table[name], `${kind} ${name}`).toBe("function");
      if (ace.isAsync) expect(table[name].constructor.name, name).toBe("AsyncFunction");
      if (kind === "expressions") expect(table[name].length, name).toBe(ace.params?.length ?? 0);
      else expect(table[name].length, name).toBe(ace.params?.length ?? 0);
    }
    expect(new Set(Object.keys(Cnds))).toEqual(declared.conditions);
    expect(new Set(Object.keys(Acts))).toEqual(declared.actions);
    expect(new Set(Object.keys(Exps))).toEqual(declared.expressions);
  });

  test("ACE IDs are unique", () => {
    const ids = [...allAces()].map(({ kind, ace }) => `${kind}:${ace.id}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every ACE, parameter and category has its words", () => {
    for (const category of Object.keys(aces))
      expect(strings.aceCategories[category], category).toBeString();
    for (const { kind, ace } of allAces()) {
      const words = strings[kind][ace.id];
      expect(words, `${kind} ${ace.id}`).toBeDefined();
      expect(words.description, ace.id).toBeString();
      if (kind === "expressions") {
        expect(words["translated-name"]).toBe(ace.expressionName);
      } else {
        expect(words["list-name"], ace.id).toBeString();
        const placeholders = new Set(
          [...words["display-text"].matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])),
        );
        expect(placeholders, ace.id).toEqual(
          new Set((ace.params ?? []).map((_: Any, i: number) => i)),
        );
      }
      for (const param of ace.params ?? []) {
        expect(words.params?.[param.id]?.name, `${ace.id}.${param.id}`).toBeString();
        expect(words.params[param.id].desc, `${ace.id}.${param.id}`).toBeString();
        for (const item of param.items ?? [])
          expect(
            words.params[param.id].items?.[item],
            `${ace.id}.${param.id}.${item}`,
          ).toBeString();
      }
    }
    // Nothing left over from a renamed ACE.
    for (const kind of ["conditions", "actions", "expressions"]) {
      const ids = new Set([...allAces()].filter((a) => a.kind === kind).map((a) => a.ace.id));
      expect(new Set(Object.keys(strings[kind]))).toEqual(ids);
    }
  });

  test("the On error choices match what the actions report", async () => {
    const items = aces.errors.conditions.find((c: Any) => c.id === "on-error").params[0].items;
    const { inst } = await start();
    items.forEach((item: string, index: number) => {
      inst._error = { action: item, code: "x", message: "" };
      expect(Cnds.OnError.call(inst, index)).toBe(true);
      inst._error = { action: "something-else", code: "x", message: "" };
      expect(Cnds.OnError.call(inst, index)).toBe(item === "any");
    });
    const reported = new Set(
      [...read("c3runtime/actions.js").matchAll(/this\._act\("([a-z-]+)"/g)].map((m) => m[1]),
    );
    expect(reported).toEqual(new Set(items.filter((i: string) => i !== "any")));
  });
});

describe("editor scripts", () => {
  const calls: { method: string; args: Any[] }[] = [];
  let properties: Any[] = [];
  let registered: Any;
  const context: string[] = [];

  beforeAll(async () => {
    const info = new Proxy(
      {},
      {
        get:
          (_t, method: string) =>
          (...args: Any[]) => {
            calls.push({ method, args });
            if (method === "SetProperties") properties = args[0];
          },
      },
    );
    const SDK = {
      Plugins: {} as Any,
      IPluginBase: class {
        _info = info;
        id: string;
        constructor(id: string) {
          this.id = id;
        }
        static Register(id: string, cls: Any) {
          registered = { id, cls };
        }
      },
      ITypeBase: class {},
      IInstanceBase: class {},
      PluginProperty: class {
        constructor(
          public type: string,
          public id: string,
          public initial: unknown,
        ) {}
      },
      Lang: {
        PushContext: (c: string) => context.push(c.startsWith(".") ? context.at(-1) + c : c),
        PopContext: () => context.pop(),
      },
    };
    Object.assign(globalThis, {
      SDK,
      // Construct's lang() throws on a missing string; so does this.
      lang: (key: string) => {
        const path = (key.startsWith(".") ? context.at(-1) + key : key).split(".");
        const value = path.reduce((o: Any, k) => o?.[k], lang.text);
        if (typeof value !== "string") throw new Error(`No string for ${path.join(".")}`);
        return value;
      },
    });
    await import("../addon/plugin.js");
    await import("../addon/type.js");
    await import("../addon/instance.js");
    new registered.cls();
  });

  test("registers the plugin under the addon's ID as a single global", () => {
    expect(registered.id).toBe(addon.id);
    expect((globalThis as Any).SDK.Plugins.Gamavas_Pass.Type).toBeFunction();
    expect((globalThis as Any).SDK.Plugins.Gamavas_Pass.Instance).toBeFunction();
    expect(C3.Plugins[addon.id]).toBeFunction();
    const made = Object.fromEntries(calls.map((c) => [c.method, c.args]));
    expect(made.SetIsSingleGlobal).toEqual([true]);
    expect(made.SetRuntimeModuleMainScript).toEqual(["c3runtime/main.js"]);
    expect(made.SetDOMSideScripts).toEqual([["c3runtime/domSide.js"]]);
    expect(made.AddFileDependency).toEqual([{ filename: "pass.js", type: "external-dom-script" }]);
    expect(made.SetIcon).toEqual(["icon.png", "image/png"]);
    expect(context).toEqual([]);
  });

  test("the properties match what the runtime reads, and have their words", () => {
    expect(properties.map((p) => [p.type, p.id, p.initial])).toEqual([
      ["text", "client-id", ""],
      ["check", "test-mode", false],
      ["check", "analytics", true],
      ["text", "server", ""],
    ]);
    for (const p of properties) {
      expect(strings.properties[p.id].name, p.id).toBeString();
      expect(strings.properties[p.id].desc, p.id).toBeString();
    }
    expect(Object.keys(strings.properties)).toEqual(properties.map((p) => p.id));
  });
});
