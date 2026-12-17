import * as Blockly from 'blockly';
import { ConstantProvider } from '../aily-thrasos/constant';
import { Renderer } from '../aily-thrasos/renderer';
import { RoundedDrawer } from './rounded-drawer';

class ShapeConstants extends ConstantProvider {
  private readonly classicNotchWidth = this.NOTCH_WIDTH;
  private readonly classicTabWidth = this.TAB_WIDTH;
  private readonly classicFieldRadius = this.FIELD_BORDER_RECT_RADIUS;

  constructor(public rounded: boolean) {
    super();
  }

  override init(): void {
    this.NOTCH_WIDTH = this.rounded ? 19 : this.classicNotchWidth;
    this.TAB_WIDTH = this.rounded ? 6 : this.classicTabWidth;
    this.FIELD_BORDER_RECT_RADIUS = this.rounded ? 8 : this.classicFieldRadius;
    super.init();
  }

  protected override makePuzzleTab(): Blockly.blockRendering.PuzzleTab {
    const tab = super.makePuzzleTab();
    if (!this.rounded) return tab;
    const curve = (sign: number) =>
      ` c0 ${sign * 4} ${-tab.width} ${sign * 3} ${-tab.width} ${sign * tab.height / 2} s${tab.width} ${sign * 3.5} ${tab.width} ${sign * tab.height / 2}`;
    return { ...tab, pathDown: curve(1), pathUp: curve(-1) };
  }
}

// Keep one renderer per workspace so changing style never reloads the project.
export class CycoreRenderer extends Renderer {
  private rounded = true;

  override makeConstants_(): ShapeConstants {
    return new ShapeConstants(this.rounded);
  }

  override makeRenderInfo_(block: Blockly.BlockSvg) {
    const info = super.makeRenderInfo_(block);
    // Reserve space beyond the notch even on narrow C-shaped blocks.
    if (this.rounded) info.statementEndPadding = 8;
    return info;
  }

  protected override makeDrawer_(block: Blockly.BlockSvg, info: Blockly.blockRendering.RenderInfo) {
    return this.rounded
      ? new RoundedDrawer(block, info as Blockly.thrasos.RenderInfo)
      : super.makeDrawer_(block, info);
  }

  setRounded(rounded: boolean, workspace: Blockly.WorkspaceSvg): void {
    if (this.rounded === rounded) return;
    this.rounded = rounded;
    // Existing fields cache the constants object and create their rect only once.
    const constants = this.getConstants() as ShapeConstants;
    constants.rounded = rounded;
    constants.init();
    const radius = String(constants.FIELD_BORDER_RECT_RADIUS);
    workspace.getCanvas().querySelectorAll('rect.blocklyFieldRect').forEach(field => {
      field.setAttribute('rx', radius);
      field.setAttribute('ry', radius);
    });
    workspace.render();
  }
}

Blockly.blockRendering.register('cycore', CycoreRenderer);
