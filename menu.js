'use strict';

module.exports = function (electronApp, menuState) {

  function enabled() {
    return menuState.bpmn;
  }

  function entry(label, accelerator, action) {
    return {
      label: label,
      accelerator: accelerator,
      enabled: enabled,
      action: function () {
        electronApp.emit('menu:action', action);
      }
    };
  }

  return [
    entry('Labels in shapes larger', 'CommandOrControl+Alt+Up',
      'labelStyleFonts.embeddedLarger'),
    entry('Labels in shapes smaller', 'CommandOrControl+Alt+Down',
      'labelStyleFonts.embeddedSmaller'),
    entry('Labels outside shapes larger', 'CommandOrControl+Alt+Shift+Up',
      'labelStyleFonts.externalLarger'),
    entry('Labels outside shapes smaller', 'CommandOrControl+Alt+Shift+Down',
      'labelStyleFonts.externalSmaller'),
    entry('Refit labels outside shapes', 'CommandOrControl+Alt+L',
      'labelStyleFonts.refitExternal')
  ];
};
