const SDK = globalThis.SDK;

const PLUGIN_CLASS = SDK.Plugins.Gamavas_Pass;

PLUGIN_CLASS.Type = class GamavasPassType extends SDK.ITypeBase {
  // biome-ignore lint/complexity/noUselessConstructor: Construct calls it with these arguments.
  constructor(sdkPlugin, iObjectType) {
    super(sdkPlugin, iObjectType);
  }
};
