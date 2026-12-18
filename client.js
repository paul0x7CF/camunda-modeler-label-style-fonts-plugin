(function () {
  'use strict';

  var COMMAND = 'labelStyleFonts.setSizes';

  // Ids for label styles the plugin has to create; styles already in a file keep their ids.
  var NEW_STYLE_IDS = { embedded: 'ls_embedded', external: 'ls_external' };

  // bpmn-js' own label font, written into new styles.
  var FONT_NAME = 'Arial';

  // Elements whose label bpmn-js draws outside the shape (isLabelExternal in bpmn-js 18).
  var EXTERNAL_LABEL_TYPES = [
    'bpmn:Event', 'bpmn:Gateway', 'bpmn:DataStoreReference', 'bpmn:DataObjectReference',
    'bpmn:DataInput', 'bpmn:DataOutput', 'bpmn:SequenceFlow', 'bpmn:MessageFlow', 'bpmn:Group'
  ];

  // bpmn-js wraps external labels in a 90 px box tuned to its 11 px external font.
  var DEFAULT_BOX_WIDTH = 90;
  var DEFAULT_EXTERNAL_SIZE = 11;

  // Box width at which bpmn-js does not wrap a line.
  var NO_WRAP_WIDTH = 100000;

  var MIN_SIZE = 6;
  var MAX_SIZE = 72;

  // Extra width so a line measured to the pixel is not wrapped again when drawn.
  var LINE_SLACK = 2;

  // Gap kept between a label and the edge of its lane or pool.
  var LANE_MARGIN = 4;

  // Width of the name band at the left of a horizontal pool or lane.
  var NAME_BAND = 30;

  var KINDS = ['embedded', 'external'];

  function getKind(businessObject) {
    var external = EXTERNAL_LABEL_TYPES.some(function (type) {
      return businessObject.$instanceOf(type);
    });
    return external ? 'external' : 'embedded';
  }

  /**
   * Returns the text bpmn-js shows as the element's label.
   */
  function getLabelText(businessObject) {
    if (businessObject.$instanceOf('bpmn:Group')) {
      var category = businessObject.categoryValueRef;
      return (category && category.value) || '';
    }
    if (businessObject.$instanceOf('bpmn:TextAnnotation')) {
      return businessObject.text || '';
    }
    return businessObject.name || '';
  }

  function getPlaneElements(definitions) {
    var result = [];
    (definitions.diagrams || []).forEach(function (diagram) {
      result = result.concat((diagram.plane && diagram.plane.planeElement) || []);
    });
    return result.filter(function (di) {
      return di.bpmnElement;
    });
  }

  function getDiagramStyles(definitions) {
    var result = [];
    (definitions.diagrams || []).forEach(function (diagram) {
      result = result.concat(diagram.get('labelStyle'));
    });
    return result;
  }

  /**
   * Returns which kinds of label refer to each label style of the file, as a map from style to
   * a list of kinds that is empty for a style no label refers to.
   */
  function getStyleUse(definitions) {
    var use = new Map();
    getDiagramStyles(definitions).forEach(function (style) {
      use.set(style, []);
    });
    getPlaneElements(definitions).forEach(function (di) {
      var style = di.label && di.label.labelStyle;
      if (!style) {
        return;
      }
      var kinds = use.get(style) || [];
      var kind = getKind(di.bpmnElement);
      if (kinds.indexOf(kind) === -1) {
        kinds.push(kind);
      }
      use.set(style, kinds);
    });
    return use;
  }

  // A style the plugin created stays the kind's style even while no label of that kind exists,
  // so a size set in an empty diagram is kept.
  function isPluginStyle(style, kind) {
    var id = style.id || '';
    return id === NEW_STYLE_IDS[kind] || id.indexOf(NEW_STYLE_IDS[kind] + '_') === 0;
  }

  function getFontSize(style) {
    var size = style && style.font && Number(style.font.size);
    return isFinite(size) && size > 0 ? size : null;
  }

  /**
   * Returns the font sizes the file sets for embedded and for external labels, each null if the
   * file sets none: the style of the first label of a kind decides, else a style the plugin
   * created for the kind.
   */
  function readFileSizes(definitions) {
    var sizes = { embedded: null, external: null };
    getPlaneElements(definitions).forEach(function (di) {
      var kind = getKind(di.bpmnElement);
      var size = getFontSize(di.label && di.label.labelStyle);
      if (size && sizes[kind] === null) {
        sizes[kind] = size;
      }
    });
    getStyleUse(definitions).forEach(function (kinds, style) {
      KINDS.forEach(function (kind) {
        if (sizes[kind] === null && !kinds.length && isPluginStyle(style, kind)) {
          sizes[kind] = getFontSize(style);
        }
      });
    });
    return sizes;
  }

  /**
   * Returns the given id, or the id with the first free number appended if an element of the
   * file already has it.
   */
  function findFreeId(moddle, definitions, id) {
    var styleIds = getDiagramStyles(definitions).map(function (style) {
      return style.id;
    });
    var result = id;
    for (var n = 2; moddle.ids.assigned(result) || styleIds.indexOf(result) !== -1; n++) {
      result = id + '_' + n;
    }
    return result;
  }

  /**
   * Returns a record of property changes that it applies at once and can apply again or revert,
   * so a command restores the file exactly on undo and redo.
   */
  function createChangeRecord() {
    var list = [];
    return {
      set: function (object, key, value) {
        list.push({ object: object, key: key, old: object[key], value: value });
        object[key] = value;
      },
      apply: function () {
        list.forEach(function (c) { c.object[c.key] = c.value; });
      },
      revert: function () {
        for (var i = list.length - 1; i >= 0; i--) {
          list[i].object[list[i].key] = list[i].old;
        }
      }
    };
  }

  /**
   * Returns the style each kind writes its size into: a style only that kind uses, else a style
   * the plugin created for it that no label uses, else a style both kinds share and the other
   * kind has not taken; null if there is none.
   */
  function getOwnStyles(use) {
    var own = {};
    var styles = Array.from(use.keys());
    KINDS.forEach(function (kind) {
      own[kind] = styles.find(function (style) {
        return use.get(style).length === 1 && use.get(style)[0] === kind;
      }) || styles.find(function (style) {
        return !use.get(style).length && isPluginStyle(style, kind);
      }) || styles.find(function (style) {
        return use.get(style).length > 1 && KINDS.every(function (other) {
          return own[other] !== style;
        });
      }) || null;
    });
    return own;
  }

  /**
   * Writes the sizes into the file. Every style only one kind uses takes that kind's size, as
   * does the style a kind owns; labels of a kind without a style, or with a style the kind
   * does not own, are pointed to the kind's own style, created if needed; styles labels
   * referred to before and no longer do are removed.
   */
  function writeSizes(changes, moddle, definitions, sizes) {
    var use = getStyleUse(definitions);
    var own = getOwnStyles(use);
    var diagram = definitions.diagrams[0];
    KINDS.forEach(function (kind) {
      if (!own[kind]) {
        var style = moddle.create('bpmndi:BPMNLabelStyle', {
          id: findFreeId(moddle, definitions, NEW_STYLE_IDS[kind]),
          font: moddle.create('dc:Font', { name: FONT_NAME, size: sizes[kind] })
        });
        style.$parent = diagram;
        style.font.$parent = style;
        changes.set(diagram, 'labelStyle', diagram.get('labelStyle').concat([style]));
        own[kind] = style;
      }
      use.forEach(function (kinds, style) {
        var only = kinds.length === 1 && kinds[0] === kind;
        if (!only && style !== own[kind]) {
          return;
        }
        if (!style.font) {
          var font = moddle.create('dc:Font', { name: FONT_NAME });
          font.$parent = style;
          changes.set(style, 'font', font);
        }
        changes.set(style.font, 'size', sizes[kind]);
      });
    });
    getPlaneElements(definitions).forEach(function (di) {
      var kind = getKind(di.bpmnElement);
      var style = di.label && di.label.labelStyle;
      var used = style && use.get(style);
      if (style === own[kind] || (used && used.length === 1)) {
        return;
      }
      if (!di.label) {
        if (!getLabelText(di.bpmnElement).trim()) {
          return;
        }
        var label = moddle.create('bpmndi:BPMNLabel');
        label.$parent = di;
        changes.set(di, 'label', label);
      }
      changes.set(di.label, 'labelStyle', own[kind]);
    });
    var referenced = getStyleUse(definitions);
    (definitions.diagrams || []).forEach(function (each) {
      var kept = each.get('labelStyle').filter(function (style) {
        var before = use.get(style);
        return !before || !before.length || referenced.get(style).length ||
          style === own.embedded || style === own.external;
      });
      if (kept.length !== each.get('labelStyle').length) {
        changes.set(each, 'labelStyle', kept);
      }
    });
  }

  function getSegmentBoxes(waypoints) {
    var boxes = [];
    for (var i = 1; i < waypoints.length; i++) {
      var a = waypoints[i - 1];
      var b = waypoints[i];
      boxes.push({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y)
      });
    }
    return boxes;
  }

  function getDistance(box, x, y) {
    var dx = Math.max(box.x - x, 0, x - box.x - box.width);
    var dy = Math.max(box.y - y, 0, y - box.y - box.height);
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * Returns the box a label is placed against: the shape, or for a connection the segment
   * nearest to the label, since the box of all its points would contain labels at inner
   * segments.
   */
  function getReferenceBox(target, textBox) {
    if (!target.waypoints) {
      return target;
    }
    var x = textBox.x + textBox.width / 2;
    var y = textBox.y + textBox.height / 2;
    return getSegmentBoxes(target.waypoints).reduce(function (best, segment) {
      return getDistance(segment, x, y) < getDistance(best, x, y) ? segment : best;
    });
  }

  /**
   * Returns on which sides of its reference box the text box lies. A text box that overlaps the
   * reference box is assigned by its middle, so a label reaching into its element still grows
   * away from it.
   */
  function getSides(textBox, reference) {
    var sides = {
      left: textBox.x + textBox.width <= reference.x,
      right: textBox.x >= reference.x + reference.width,
      above: textBox.y + textBox.height <= reference.y
    };
    if (!sides.left && !sides.right && !sides.above &&
        textBox.y < reference.y + reference.height) {
      var x = textBox.x + textBox.width / 2;
      sides.left = x < reference.x;
      sides.right = x > reference.x + reference.width;
      sides.above = !sides.left && !sides.right && textBox.y + textBox.height / 2 < reference.y;
    }
    return sides;
  }

  /**
   * Returns label bounds of the given width whose text of the given dimensions stands where the
   * old text stood: left of the element its right edge stays, right of it its left edge, above
   * it its bottom edge, otherwise its top edge; beside the element its middle stays at the same
   * height unless keepTop is set, above or below it on the same vertical line. bpmn-js draws
   * the text centred at the top of the label, so the label is set around it.
   */
  function placeBounds(oldBox, sides, dimensions, width, keepTop) {
    var x = oldBox.x + oldBox.width / 2 - dimensions.width / 2;
    var y = oldBox.y;
    if (sides.left) {
      x = oldBox.x + oldBox.width - dimensions.width;
    } else if (sides.right) {
      x = oldBox.x;
    }
    if ((sides.left || sides.right) && !keepTop) {
      y = oldBox.y + oldBox.height / 2 - dimensions.height / 2;
    } else if (sides.above) {
      y = oldBox.y + oldBox.height - dimensions.height;
    }
    // Fractional bounds: a rounded half pixel would add up over repeated size steps.
    return {
      x: x - (width - dimensions.width) / 2,
      y: y,
      width: width,
      height: dimensions.height
    };
  }

  /**
   * Draws labels with the font sizes stored in the file and lets them be changed from the menu.
   * The text renderer reads its style objects on every drawing, so changing them in place and
   * redrawing is enough.
   */
  function LabelStyleFonts(eventBus, textRenderer, elementRegistry, bpmnjs, moddle, modeling,
      commandStack, canvas, editorActions, directEditing) {
    var styles = {
      embedded: textRenderer.getDefaultStyle(),
      external: textRenderer.getExternalStyle()
    };
    var defaults = { embedded: styles.embedded.fontSize, external: styles.external.fontSize };
    var fileHasSizes = false;
    var labelsKeepingBounds = [];

    function getRendererSizes() {
      return { embedded: styles.embedded.fontSize, external: styles.external.fontSize };
    }

    function setRendererSizes(sizes) {
      styles.embedded.fontSize = sizes.embedded;
      styles.external.fontSize = sizes.external;
    }

    /**
     * Returns every element except the roots, which have no graphics to redraw.
     */
    function getRedrawnElements() {
      return elementRegistry.filter(function (element) {
        return element.parent;
      });
    }

    function getDefaultBoxWidth() {
      return Math.round(DEFAULT_BOX_WIDTH * styles.external.fontSize / DEFAULT_EXTERNAL_SIZE);
    }

    function measure(text, width) {
      var dimensions = textRenderer.getDimensions(text, {
        box: { width: width },
        style: styles.external
      });
      return { width: Math.ceil(dimensions.width), height: Math.ceil(dimensions.height) };
    }

    function getTextLines(textElement) {
      return Array.prototype.map.call(textElement.querySelectorAll('tspan'), function (tspan) {
        return tspan.textContent.trim();
      });
    }

    function getLines(text, width) {
      return getTextLines(textRenderer.createText(text, {
        box: { width: width },
        align: 'center-top',
        style: styles.external
      })).filter(Boolean);
    }

    function countLines(text, width) {
      return getLines(text, width).length;
    }

    /**
     * Returns the width of the longest part bpmn-js never breaks: words, and parts of words
     * after a hyphen or at a soft hyphen, which it draws as a hyphen.
     */
    function measureLongestPart(text) {
      var parts = text.split(/\s+|(?<=-)|(?<=\u00AD)/).filter(Boolean);
      return Math.max.apply(null, parts.map(function (part) {
        return measure(part.replace(/\u00AD$/, '-'), NO_WRAP_WIDTH).width;
      }));
    }

    /**
     * Returns the box the label's text takes with the current font: bpmn-js draws it centred at
     * the top of the label, wrapped at the label's width.
     */
    function getTextBox(label, text) {
      var dimensions = measure(text, label.width);
      return {
        x: label.x + (label.width - dimensions.width) / 2,
        y: label.y,
        width: dimensions.width,
        height: dimensions.height
      };
    }

    /**
     * Returns the lines the label shows, empty ones included if keepEmpty is set: as drawn, or
     * for a label that is not drawn (on a plane that is not shown) as bpmn-js would wrap it.
     */
    function getDrawnLines(label, keepEmpty) {
      var gfx = elementRegistry.getGraphics(label);
      var textElement = gfx && gfx.querySelector('text');
      var lines = textElement ? getTextLines(textElement) : [];
      if (lines.some(Boolean)) {
        return keepEmpty ? lines : lines.filter(Boolean);
      }
      return getLines(getLabelText(label.businessObject), label.width);
    }

    /**
     * Returns the narrowest width from width up to limit at which the text takes at most the
     * given number of lines, or limit if none does.
     */
    function findWidth(text, width, lines, limit) {
      var result = width;
      while (countLines(text, result) > lines && result < limit) {
        result++;
      }
      return result;
    }

    function getCentre(element) {
      return { x: element.x + element.width / 2, y: element.y + element.height / 2 };
    }

    function contains(element, point) {
      return element.x < point.x && point.x < element.x + element.width &&
        element.y < point.y && point.y < element.y + element.height;
    }

    function isHorizontal(element) {
      return !element.di || element.di.isHorizontal !== false;
    }

    /**
     * Returns the left and right edge of the area a label may use: the smallest lane that holds
     * its element, else its pool, both without their name band, else null.
     */
    function findLaneOrPool(target) {
      if (target.waypoints) {
        return null;
      }
      var root = canvas.findRoot(target);
      var centre = getCentre(target);
      var holders = elementRegistry.filter(function (element) {
        return (element.type === 'bpmn:Lane' || element.type === 'bpmn:Participant') &&
          canvas.findRoot(element) === root && contains(element, centre);
      }).sort(function (a, b) {
        return a.width * a.height - b.width * b.height;
      });
      if (!holders.length) {
        return null;
      }
      var holder = holders[0];
      var band = isHorizontal(holder) ? NAME_BAND : 0;
      return { left: holder.x + band, right: holder.x + holder.width };
    }

    /**
     * Returns the widest box a label may wrap into: bpmn-js' box grown with the font, narrowed to
     * the room left in the element's lane or pool if the label stands in it, but never narrower
     * than the longest part of the text.
     */
    function getBoxWidth(text, oldBox, target, sides) {
      var width = getDefaultBoxWidth();
      var area = findLaneOrPool(target);
      if (area) {
        var left = area.left + LANE_MARGIN;
        var right = area.right - LANE_MARGIN;
        var anchor = sides.left ? oldBox.x + oldBox.width :
          sides.right ? oldBox.x : oldBox.x + oldBox.width / 2;
        if (left < anchor && anchor < right) {
          var room = sides.left ? anchor - left :
            sides.right ? right - anchor : 2 * Math.min(anchor - left, right - anchor);
          width = Math.min(width, room);
        }
      }
      return Math.max(width, measureLongestPart(text) + LINE_SLACK);
    }

    /**
     * Returns bounds that wrap the text anew into the widest box it may take, placed where the
     * old text box was.
     */
    function fitBounds(label, text, oldBox, keepTop) {
      var target = label.labelTarget;
      var sides = getSides(oldBox, getReferenceBox(target, oldBox));
      var limit = getBoxWidth(text, oldBox, target, sides);
      var lines = countLines(text, limit);
      var width = findWidth(text, Math.min(measure(text, limit).width + LINE_SLACK, limit),
        lines, limit);
      return placeBounds(oldBox, sides, measure(text, width), width, keepTop);
    }

    /**
     * Returns bounds that keep the label's drawn lines with the new font size, placed where the
     * old text box was: the box is as wide as the longest of those lines measured anew, which
     * every line fits into and no two lines do; a label without lines keeps its bounds.
     */
    function scaleBounds(label, oldBox, oldLines) {
      if (!oldLines.length) {
        return { x: label.x, y: label.y, width: label.width, height: label.height };
      }
      var text = getLabelText(label.businessObject);
      var sides = getSides(oldBox, getReferenceBox(label.labelTarget, oldBox));
      var longest = Math.max.apply(null, oldLines.map(function (line) {
        return measure(line, NO_WRAP_WIDTH).width;
      }));
      var width = findWidth(text, longest + LINE_SLACK, oldLines.length, NO_WRAP_WIDTH);
      return placeBounds(oldBox, sides, measure(text, width), width, false);
    }

    function setLabelBounds(changes, label, bounds) {
      ['x', 'y', 'width', 'height'].forEach(function (key) {
        changes.set(label, key, bounds[key]);
      });
      var di = label.di;
      if (!di.label) {
        var diLabel = moddle.create('bpmndi:BPMNLabel');
        diLabel.$parent = di;
        changes.set(di, 'label', diLabel);
      }
      if (!di.label.bounds) {
        var diBounds = moddle.create('dc:Bounds');
        diBounds.$parent = di.label;
        changes.set(di.label, 'bounds', diBounds);
      }
      ['x', 'y', 'width', 'height'].forEach(function (key) {
        changes.set(di.label.bounds, key, bounds[key]);
      });
    }

    function getExternalLabels() {
      return elementRegistry.filter(function (element) {
        return element.type === 'label' && getLabelText(element.businessObject).trim();
      });
    }

    function getTextAnnotations() {
      return elementRegistry.filter(function (element) {
        return element.type === 'bpmn:TextAnnotation' && element.businessObject.text;
      });
    }

    function getAnnotationTextHeight(shape) {
      return textRenderer.getTextAnnotationBounds(shape, shape.businessObject.text).height;
    }

    // The importer sizes shapes and labels with the renderer's styles, so the file's sizes are
    // set as soon as it is parsed. A file that fails to parse leaves the open diagram as it is.
    eventBus.on('import.parse.complete', function (event) {
      if (event.error || !event.definitions) {
        return;
      }
      var sizes = readFileSizes(event.definitions);
      fileHasSizes = Boolean(sizes.embedded || sizes.external);
      setRendererSizes({
        embedded: sizes.embedded || defaults.embedded,
        external: sizes.external || defaults.external
      });
    });

    // The importer fits every external label anew into bpmn-js' box. In a file with sizes the
    // saved bounds are taken back, so it opens as it was saved; other files open as without
    // the plugin.
    eventBus.on('import.done', function () {
      if (!fileHasSizes) {
        return;
      }
      getExternalLabels().forEach(function (label) {
        var bounds = label.di.label && label.di.label.bounds;
        if (bounds && bounds.width && bounds.height) {
          label.x = bounds.x;
          label.y = bounds.y;
          label.width = bounds.width;
          label.height = bounds.height;
        }
      });
      eventBus.fire('elements.changed', { elements: getRedrawnElements() });
    });

    // bpmn-js fits an element's label after every property update. A name change is fitted once
    // by the rename it triggers, so the update's own second fit and any update without a name
    // change keep the label's bounds. The low priority puts this after that rename.
    eventBus.on('commandStack.element.updateProperties.preExecute', function (event) {
      var label = event.context.element.label;
      if (label && !('name' in event.context.properties)) {
        labelsKeepingBounds.push(label);
      }
    });
    eventBus.on('commandStack.element.updateProperties.postExecute', 500, function (event) {
      var label = event.context.element.label;
      if (label && 'name' in event.context.properties) {
        labelsKeepingBounds.push(label);
      }
    });
    eventBus.on('commandStack.element.updateProperties.postExecuted', function (event) {
      var label = event.context.element.label;
      labelsKeepingBounds = labelsKeepingBounds.filter(function (kept) {
        return kept !== label;
      });
    });

    // bpmn-js asks for new label bounds on import, on a rename and after a property update.
    textRenderer.getExternalLabelBounds = function (bounds, text) {
      if (bounds.labelTarget) {
        if (labelsKeepingBounds.indexOf(bounds) !== -1) {
          return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
        }
        // The drawn lines still show the old name. The top is kept because bpmn-js then fits
        // the label's height from there.
        var oldBox = getTextBox(bounds, getDrawnLines(bounds, true).join('\n'));
        return fitBounds(bounds, text, oldBox, true);
      }
      // On import bpmn-js passes the bounds from the file without a label.
      var width = Math.max(bounds.width, getDefaultBoxWidth());
      var dimensions = measure(text, width);
      return {
        x: Math.round(bounds.x + bounds.width / 2 - dimensions.width / 2),
        y: bounds.y,
        width: dimensions.width,
        height: dimensions.height
      };
    };

    commandStack.registerHandler(COMMAND, function () {

      // A new external size keeps every external label's lines; a refit wraps them anew. On redo
      // the recorded changes are applied again rather than measured again.
      this.execute = function (context) {
        if (context.changes) {
          context.changes.apply();
          setRendererSizes(context.sizes);
          return getRedrawnElements();
        }
        context.oldSizes = getRendererSizes();
        var resize = context.refit || context.sizes.external !== context.oldSizes.external;
        var labels = resize ? getExternalLabels().map(function (label) {
          return {
            label: label,
            oldBox: getTextBox(label, getLabelText(label.businessObject)),
            lines: getDrawnLines(label, false)
          };
        }) : [];
        var annotations = context.sizes.embedded === context.oldSizes.embedded ? [] :
          getTextAnnotations().map(function (shape) {
            return { shape: shape, oldTextHeight: getAnnotationTextHeight(shape) };
          });
        var changes = createChangeRecord();
        writeSizes(changes, moddle, bpmnjs.getDefinitions(), context.sizes);
        setRendererSizes(context.sizes);
        labels.forEach(function (entry) {
          var text = getLabelText(entry.label.businessObject);
          setLabelBounds(changes, entry.label, context.refit ?
            fitBounds(entry.label, text, entry.oldBox, false) :
            scaleBounds(entry.label, entry.oldBox, entry.lines));
        });
        // A text annotation keeps the room it had below its text.
        context.annotations = annotations.map(function (entry) {
          var room = Math.max(0, entry.shape.height - entry.oldTextHeight);
          return { shape: entry.shape, height: getAnnotationTextHeight(entry.shape) + room };
        });
        context.changes = changes;
        return getRedrawnElements();
      };

      // Resizing goes through modeling so the associations of a text annotation follow it.
      this.postExecute = function (context) {
        context.annotations.forEach(function (entry) {
          var shape = entry.shape;
          if (entry.height !== shape.height) {
            modeling.resizeShape(shape, {
              x: shape.x, y: shape.y, width: shape.width, height: entry.height
            });
          }
        });
      };

      this.revert = function (context) {
        context.changes.revert();
        setRendererSizes(context.oldSizes);
        return getRedrawnElements();
      };
    });

    function setSizes(sizes, refit) {
      var current = getRendererSizes();
      if (!refit && sizes.embedded === current.embedded && sizes.external === current.external) {
        return;
      }
      // A command run while a label is edited would end the editing and lose the typed text.
      if (directEditing.isActive()) {
        directEditing.complete();
      }
      commandStack.execute(COMMAND, { sizes: sizes, refit: refit });
    }

    /**
     * Returns an action that changes one kind's size by the step, never past the limits and
     * never against the step's direction for a size from a file that lies outside them.
     */
    function stepSize(kind, step) {
      return function () {
        var sizes = getRendererSizes();
        var next = sizes[kind] + step;
        sizes[kind] = step > 0 ? Math.max(sizes[kind], Math.min(MAX_SIZE, next)) :
          Math.min(sizes[kind], Math.max(MIN_SIZE, next));
        setSizes(sizes, false);
      };
    }

    editorActions.register({
      'labelStyleFonts.embeddedLarger': stepSize('embedded', 1),
      'labelStyleFonts.embeddedSmaller': stepSize('embedded', -1),
      'labelStyleFonts.externalLarger': stepSize('external', 1),
      'labelStyleFonts.externalSmaller': stepSize('external', -1),
      'labelStyleFonts.refitExternal': function () {
        setSizes(getRendererSizes(), true);
      }
    });
  }

  LabelStyleFonts.$inject = ['eventBus', 'textRenderer', 'elementRegistry', 'bpmnjs', 'moddle',
    'modeling', 'commandStack', 'canvas', 'editorActions', 'directEditing'];

  // Same registration as registerBpmnJSPlugin of camunda-modeler-plugin-helpers.
  window.plugins = window.plugins || [];
  window.plugins.push({
    plugin: {
      __init__: ['labelStyleFonts'],
      labelStyleFonts: ['type', LabelStyleFonts]
    },
    type: 'bpmn.modeler.additionalModules'
  });
})();
