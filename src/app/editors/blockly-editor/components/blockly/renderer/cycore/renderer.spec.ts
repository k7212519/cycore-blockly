import * as Blockly from 'blockly';
import { CycoreRenderer } from './renderer';

describe('Cycore block styles', () => {
  let host: HTMLDivElement;
  let workspace: Blockly.WorkspaceSvg;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    workspace = Blockly.inject(host, { renderer: 'cycore', sounds: false });
  });

  afterEach(() => {
    workspace?.dispose();
    host.remove();
  });

  it('round-trips nested statements and values without replacing blocks or changing the project', async () => {
    const loop = workspace.newBlock('controls_repeat_ext');
    const times = workspace.newBlock('math_number');
    const condition = workspace.newBlock('controls_if');
    for (const block of [loop, times, condition]) {
      block.initSvg();
      block.render();
    }
    loop.getInput('TIMES')!.connection!.connect(times.outputConnection!);
    loop.getInput('DO')!.connection!.connect(condition.previousConnection!);
    await Blockly.renderManagement.finishQueuedRenders();
    const snapshot = Blockly.serialization.workspaces.save(workspace);
    const renderer = workspace.getRenderer() as CycoreRenderer;
    expect(renderer).toBeInstanceOf(CycoreRenderer);
    const path = () => loop.getSvgRoot().querySelector('.blocklyPath')!.getAttribute('d');
    const rounded = path();
    expect(rounded).toContain('q');
    renderer.setRounded(false, workspace);
    await Blockly.renderManagement.finishQueuedRenders();
    expect(path()).not.toEqual(rounded);
    expect(renderer.getConstants().FIELD_BORDER_RECT_RADIUS).toBe(4);
    renderer.setRounded(true, workspace);
    await Blockly.renderManagement.finishQueuedRenders();
    expect(renderer.getConstants().FIELD_BORDER_RECT_RADIUS).toBe(8);
    expect(path()).toEqual(rounded);
    expect(loop.getInputTargetBlock('DO')).toBe(condition);
    expect(loop.getInputTargetBlock('TIMES')).toBe(times);
    expect(Blockly.serialization.workspaces.save(workspace)).toEqual(snapshot);
  });
});
