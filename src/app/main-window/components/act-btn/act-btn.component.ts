import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { ToolbarIconComponent } from '../../../components/menu/toolbar-icon.component';
import { IMenuItem } from '../../../configs/menu.config';

type ActionState = NonNullable<IMenuItem['state']>;

@Component({
  selector: 'app-act-btn',
  imports: [ToolbarIconComponent],
  templateUrl: './act-btn.component.html',
  styleUrl: './act-btn.component.scss'
})
export class ActBtnComponent implements OnChanges, OnDestroy {
  @Input() action: string;
  @Input() label: string;
  @Input() state: ActionState = 'default';
  @Output() stateChange = new EventEmitter<ActionState>();
  private resetTimer?: ReturnType<typeof setTimeout>;

  ngOnChanges(): void {
    clearTimeout(this.resetTimer);
    if (this.state !== 'doing' && this.state !== 'default') {
      this.resetTimer = setTimeout(() => this.stateChange.emit('default'), 6000);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.resetTimer);
  }
}
