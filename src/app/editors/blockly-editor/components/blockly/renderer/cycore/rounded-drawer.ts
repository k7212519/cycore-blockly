import * as Blockly from 'blockly';
import { Drawer } from '../aily-thrasos/drawer';

const RADIUS = 9;

// Round the ends of each solid section independently. The foot of a loop
// can be only 10px tall, and short statements can end just past the notch.
function rightEdge(x: number, top: number, bottom: number, topRoom: number, bottomRoom: number): string {
  const radius = Math.min(RADIUS, Math.max(0, bottom - top) / 2);
  const a = Math.max(0, Math.min(radius, topRoom));
  const b = Math.max(0, Math.min(radius, bottomRoom));
  return ` H${x - a} q${a} 0 ${a} ${a} V${bottom - b} q0 ${b} ${-b} ${b}`;
}

export class RoundedDrawer extends Drawer {
  protected override drawOutline_(): void {
    const { topRow, bottomRow, rows, startX: left, startY, width: right, outputConnection: output } = this.info_;
    // Preserve Blockly's collapsed-block indicator and its special measurements.
    if (this.info_.isCollapsed) {
      super.drawOutline_();
      return;
    }

    this.positionPreviousConnection_();
    this.positionNextConnection_();
    this.positionOutputConnection_();
    const { NOTCH: notch, PUZZLE_TAB: tab } = this.constants_;
    const hat = topRow.elements.some(element => Blockly.blockRendering.Types.isHat(element));
    const upper = output ? Math.min(5, output.connectionOffsetY) : this.block_.getPreviousBlock() ? 3 : 8;
    let top = startY;
    let room = (right - left) / 2;
    if (hat) {
      const span = Math.min(this.constants_.START_HAT_WIDTH, right - left - RADIUS);
      this.outlinePath_ = `M${left} ${top + 7} q0 -7 7 -9 C${left + 30} ${top - 12} ${left + span - 30} ${top - 12} ${left + span - 8} ${top - 2} q5 2 8 2`;
      room = right - left - span;
    } else {
      this.outlinePath_ = `M${left} ${top + upper} q0 ${-upper} ${upper} ${-upper}`;
      if (topRow.connection) {
        const x = left + topRow.notchOffset;
        this.outlinePath_ += ` H${x} ${notch.pathLeft}`;
        room = right - x - notch.width;
      }
    }

    for (const row of rows) {
      if (row.hasStatement) {
        const input = row.getLastInput() as Blockly.blockRendering.StatementInput;
        const x = input.xPos + input.notchOffset;
        const free = right - x - notch.width;
        const inner = Math.min(8, row.height / 2, input.notchOffset);
        const end = row.yPos + row.height;
        this.outlinePath_ += rightEdge(right, top, row.yPos, room, free)
          + ` H${x + notch.width} ${notch.pathRight} H${input.xPos + inner}`
          + ` q${-inner} 0 ${-inner} ${inner} V${end - inner} q0 ${inner} ${inner} ${inner}`
          + ` H${x} ${notch.pathLeft}`;
        top = end;
        room = free;
        this.positionStatementInputConnection_(row);
      } else if (row.hasExternalInput) {
        this.outlinePath_ += rightEdge(right, top, row.yPos, room, 0) + tab.pathDown;
        this.positionExternalValueConnection_(row);
        top = row.yPos + tab.height;
        room = 0;
      }
    }

    const y = bottomRow.baseline;
    const next = bottomRow.connection;
    const bottomRoom = next ? right - next.xPos - notch.width : (right - left) / 2;
    this.outlinePath_ += rightEdge(right, top, y, room, bottomRoom);
    if (next) this.outlinePath_ += ` H${next.xPos + notch.width} ${notch.pathRight}`;
    const lower = output
      ? Math.max(0, Math.min(8, y - output.connectionOffsetY - tab.height))
      : this.block_.getNextBlock() ? 3 : 8;
    this.outlinePath_ += ` H${left + lower} q${-lower} 0 ${-lower} ${-lower}`;
    if (output) this.outlinePath_ += ` V${output.connectionOffsetY + tab.height} ${tab.pathUp}`;
    this.outlinePath_ += ' Z';
  }

  protected override drawInlineInput_(input: Blockly.blockRendering.InlineInput): void {
    const x = input.xPos + input.connectionWidth;
    const y = input.centerline - input.height / 2;
    const w = input.width - input.connectionWidth;
    const h = input.height;
    const tabY = input.connectionOffsetY;
    const r = Math.min(RADIUS, w / 2, h / 2);
    const a = Math.min(r, tabY);
    const b = Math.max(0, Math.min(r, h - tabY - input.connectionHeight));
    this.inlinePath_ += ` M${x} ${y + a} V${y + tabY} ${this.constants_.PUZZLE_TAB.pathDown}`
      + ` V${y + h - b} q0 ${b} ${b} ${b} H${x + w - r} q${r} 0 ${r} ${-r}`
      + ` V${y + r} q0 ${-r} ${-r} ${-r} H${x + a} q${-a} 0 ${-a} ${a} Z`;
    this.positionInlineInputConnection_(input);
  }
}
