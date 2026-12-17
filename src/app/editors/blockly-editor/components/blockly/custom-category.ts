import * as Blockly from 'blockly';
import { createCategoryIcon } from './category-icon';

class CustomCategory extends Blockly.ToolboxCategory {
  override createIconDom_() {
    return createCategoryIcon(this.toolboxItemDef_);
  }
}

class CustomCollapsibleCategory extends Blockly.CollapsibleToolboxCategory {
  override createDom_() {
    const dom = super.createDom_();
    // Keep Blockly's own expand/collapse indicator and its open/closed state.
    this.rowContents_?.prepend(createCategoryIcon(this.toolboxItemDef_));
    return dom;
  }
}

Blockly.registry.register(
  Blockly.registry.Type.TOOLBOX_ITEM,
  Blockly.ToolboxCategory.registrationName,
  CustomCategory,
  true,
);

Blockly.registry.register(
  Blockly.registry.Type.TOOLBOX_ITEM,
  Blockly.CollapsibleToolboxCategory.registrationName,
  CustomCollapsibleCategory,
  true,
);
