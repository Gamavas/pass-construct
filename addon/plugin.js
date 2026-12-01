const SDK = globalThis.SDK;

// Construct knows the plugin by this ID. Never change it: projects using the plugin would break.
const PLUGIN_ID = "Gamavas_Pass";

const PLUGIN_CLASS = class GamavasPassPlugin extends SDK.IPluginBase {
  constructor() {
    super(PLUGIN_ID);

    SDK.Lang.PushContext(`plugins.${PLUGIN_ID.toLowerCase()}`);

    this._info.SetName(globalThis.lang(".name"));
    this._info.SetDescription(globalThis.lang(".description"));
    this._info.SetCategory("web");
    this._info.SetAuthor("Gamavas");
    this._info.SetHelpUrl(globalThis.lang(".help-url"));
    this._info.SetIcon("icon.png", "image/png");
    this._info.SetIsSingleGlobal(true);
    this._info.SetRuntimeModuleMainScript("c3runtime/main.js");

    // The game may run in a Web Worker, which can't open popups or reach the page: the Gamavas
    // script and the code that drives it run in the page.
    this._info.SetDOMSideScripts(["c3runtime/domSide.js"]);
    // The Gamavas script (gamavas.fun/sdk/pass.js), bundled so it loads first, offline too. In the
    // sign-in popup it hands the result back to the game and closes before the game loads.
    this._info.AddFileDependency({ filename: "pass.js", type: "external-dom-script" });

    SDK.Lang.PushContext(".properties");
    this._info.SetProperties([
      new SDK.PluginProperty("text", "client-id", ""),
      new SDK.PluginProperty("check", "test-mode", false),
      new SDK.PluginProperty("check", "analytics", true),
      new SDK.PluginProperty("text", "server", ""),
    ]);
    SDK.Lang.PopContext(); // .properties

    SDK.Lang.PopContext();
  }
};

SDK.Plugins.Gamavas_Pass = PLUGIN_CLASS;
PLUGIN_CLASS.Register(PLUGIN_ID, PLUGIN_CLASS);
