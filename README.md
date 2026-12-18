# Label Style Fonts

A [Camunda Modeler](https://github.com/camunda/camunda-modeler) plugin that sets the font size of BPMN labels and stores it in the diagram file.

BPMN can store label fonts as `bpmndi:BPMNLabelStyle` with a `dc:Font size`, but the Camunda Modeler and bpmn.io ignore them and always draw labels at 12 px inside shapes and 11 px outside shapes. This plugin reads those styles, draws the labels with them and lets you change them from the menu.

## Features

* Two sizes per diagram, split the way bpmn-js draws labels:
  * labels in shapes: tasks, sub-processes, pools, lanes and text annotations
  * labels outside shapes: events, gateways, data objects and stores, sequence and message flows and groups
* A larger or smaller size for labels outside shapes scales every such label in place. Its line breaks stay, and it keeps the side of its element it stands on.
* Refit wraps the labels outside shapes anew within the room of their lane or pool.
* Every change is one step you can undo and redo, and it is saved in the file. A saved diagram opens exactly as it was saved.
* Text annotations grow with the size of labels in shapes and keep any extra room you gave them.
* Files without label styles open exactly as without the plugin. Label styles written by other tools are taken over.

## Menu

All entries are under **Plugins › Label Style Fonts**. On macOS, Cmd replaces Ctrl.

| Entry | Shortcut |
|---|---|
| Labels in shapes larger | Ctrl+Alt+Up |
| Labels in shapes smaller | Ctrl+Alt+Down |
| Labels outside shapes larger | Ctrl+Alt+Shift+Up |
| Labels outside shapes smaller | Ctrl+Alt+Shift+Down |
| Refit labels outside shapes | Ctrl+Alt+L |

## Installation

1. Download this repository as a ZIP file from the latest release, or clone it.
2. Put the folder into the `resources/plugins` folder of the Modeler's user data directory, so that `index.js` lies directly inside it:
   * Windows: `%APPDATA%\camunda-modeler\resources\plugins\label-style-fonts`
   * macOS: `~/Library/Application Support/camunda-modeler/resources/plugins/label-style-fonts`
   * Linux: `~/.config/camunda-modeler/resources/plugins/label-style-fonts`
3. Restart the Camunda Modeler.

The plugin is plain JavaScript and needs no build step.

## How the sizes are stored

The plugin writes two label styles into the diagram and lets every label refer to the one of its kind:

```xml
<bpmndi:BPMNShape id="Task_1_di" bpmnElement="Task_1">
  <dc:Bounds x="280" y="120" width="100" height="80" />
  <bpmndi:BPMNLabel labelStyle="ls_embedded" />
</bpmndi:BPMNShape>
...
<bpmndi:BPMNLabelStyle id="ls_embedded">
  <dc:Font name="Arial" size="14" />
</bpmndi:BPMNLabelStyle>
<bpmndi:BPMNLabelStyle id="ls_external">
  <dc:Font name="Arial" size="14" />
</bpmndi:BPMNLabelStyle>
```

## Examples

The folder [`example`](example) holds the same diagram twice, with pools, lanes, a group, a data object, a text annotation and a message flow, each as a BPMN file and as an image drawn by bpmn-js 18.25.1, the version in Camunda Modeler 5.51.1, with the plugin:

| File | Labels in shapes | Labels outside shapes |
|---|---|---|
| [`labels-in-shapes-18-outside-11.bpmn`](example/labels-in-shapes-18-outside-11.bpmn) | 18 px | 11 px |
| [`labels-in-shapes-12-outside-16.bpmn`](example/labels-in-shapes-12-outside-16.bpmn) | 12 px | 16 px |

Labels in shapes at 18 px, labels outside shapes at 11 px:

![Example diagram with labels in shapes at 18 px and labels outside shapes at 11 px](example/labels-in-shapes-18-outside-11.png)

Labels in shapes at 12 px, labels outside shapes at 16 px:

![Example diagram with labels in shapes at 12 px and labels outside shapes at 16 px](example/labels-in-shapes-12-outside-16.png)

## Limits

* There is one size for labels in shapes and one for labels outside shapes per diagram. Different styles per label from other tools are unified on the first change.
* The font family in a style is not read. Labels keep the Modeler's font.
* Task and sub-process boxes do not grow with the font. Resize them by hand.
* Refit keeps labels within their lane or pool from left to right, not from top to bottom.
* Other BPMN tools, bpmn.io included, ignore the sizes and draw their defaults.
* On some Intel graphics drivers Ctrl+Alt+Up and Ctrl+Alt+Down rotate the screen. Use the menu there.
* Tested with Camunda Modeler 5.51.1 (bpmn-js 18.25.1) on Windows. The plugin relies on bpmn-js internals that may change in later versions.

## License

[MIT](LICENSE)
