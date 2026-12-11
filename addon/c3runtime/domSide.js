// Runs in the page, where the Gamavas script (pass.js) is. The game may run in a Web Worker, which
// can't open popups, so the runtime sends its calls here.
{
  // Must match instance.js.
  const DOM_COMPONENT_ID = "gamavas-pass";
  const METHODS = new Set([
    "signIn",
    "signOut",
    "unlock",
    "achievements",
    "progress",
    "owns",
    "purchase",
    "getAccessToken",
    "items",
    "buy",
    "consume",
  ]);
  const NEEDS_GESTURE = new Set(["signIn", "purchase", "buy"]);

  const plain = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));

  // Browsers only open popups from a click. A worker's game reacts to the click a moment later,
  // still within the click's "transient activation" in current browsers, so go now when it's
  // active; otherwise on the player's next click or key.
  function onGesture(fn) {
    const activation = globalThis.navigator?.userActivation;
    if (!activation || activation.isActive) return fn();
    const events = ["pointerup", "touchend", "keyup"];
    const once = () => {
      for (const type of events) document.removeEventListener(type, once, true);
      fn();
    };
    for (const type of events) document.addEventListener(type, once, true);
  }

  /** The bundled pass.js normally loaded first. If not, wait a moment, then load it from Gamavas. */
  async function loadSdk(issuer) {
    for (let waited = 0; !globalThis.GamavasPass && waited < 2000; waited += 50)
      await new Promise((resolve) => setTimeout(resolve, 50));
    if (globalThis.GamavasPass) return globalThis.GamavasPass;
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `${issuer.replace(/\/api\/auth\/?$/, "")}/sdk/pass.js`;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
    if (!globalThis.GamavasPass) throw new Error("no GamavasPass");
    return globalThis.GamavasPass;
  }

  const HANDLER_CLASS = class GamavasPassDOMHandler extends globalThis.DOMHandler {
    constructor(iRuntime) {
      super(iRuntime, DOM_COMPONENT_ID);
      this._pass = null;
      this._started = false;
      this._waiting = [];
      this.AddRuntimeMessageHandlers([
        ["init", (e) => this._init(e)],
        ["call", (e) => this._call(e)],
      ]);
    }

    async _init(options) {
      let sdk;
      try {
        sdk = await loadSdk(options.issuer);
      } catch {
        this._start(null);
        return { player: null, error: "Couldn't load the Gamavas script." };
      }
      const pass = sdk.create({
        clientId: options.clientId,
        issuer: options.issuer,
        analytics: options.analytics,
        test: options.test,
      });
      pass.onChange((player) => this.PostToRuntime("player", { player: plain(player) }));
      // Back from a full-page sign-in (used when the popup was blocked): finish it first.
      await pass.ready;
      this._start(pass);
      return { player: plain(pass.user) };
    }

    _start(pass) {
      this._pass = pass;
      this._started = true;
      const waiting = this._waiting;
      this._waiting = [];
      for (const run of waiting) run();
    }

    _call({ id, method, args }) {
      const reply = (message) => this.PostToRuntime("reply", { id, ...message });
      const fail = (e) =>
        reply({
          ok: false,
          code: e?.code || "error",
          message: e?.message || String(e),
        });
      const run = () => {
        const pass = this._pass;
        if (!pass) return fail({ code: "network", message: "Couldn't load the Gamavas script." });
        if (!METHODS.has(method)) return fail({ code: "bad_request", message: `No ${method}.` });
        const go = () => {
          let result;
          try {
            result = pass[method](...(args || []));
          } catch (e) {
            return fail(e);
          }
          Promise.resolve(result).then((data) => reply({ ok: true, data: plain(data) }), fail);
        };
        if (NEEDS_GESTURE.has(method)) onGesture(go);
        else go();
      };
      if (this._started) run();
      else this._waiting.push(run);
    }
  };

  globalThis.RuntimeInterface.AddDOMHandlerClass(HANDLER_CLASS);
}
