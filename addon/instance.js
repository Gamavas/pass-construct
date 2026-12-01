const SDK = globalThis.SDK;

const PLUGIN_CLASS = SDK.Plugins.Gamavas_Pass;

PLUGIN_CLASS.Instance = class GamavasPassEditorInstance extends SDK.IInstanceBase {
  // biome-ignore lint/complexity/noUselessConstructor: Construct calls it with these arguments.
  constructor(sdkType, inst) {
    super(sdkType, inst);
  }

  Release() {}

  OnCreate() {}

  OnPropertyChanged(_id, _value) {}

  LoadC2Property(_name, _valueString) {
    return false;
  }
};
