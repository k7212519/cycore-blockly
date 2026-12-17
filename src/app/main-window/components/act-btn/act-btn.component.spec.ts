import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActBtnComponent } from './act-btn.component';

describe('Toolbar action', () => {
  it('keeps the action accessible and cancels the previous result timer on retry', fakeAsync(() => {
    const fixture = TestBed.createComponent(ActBtnComponent);
    const change = jasmine.createSpy('stateChange');
    fixture.componentInstance.stateChange.subscribe(change);
    fixture.componentRef.setInput('action', 'upload');
    fixture.componentRef.setInput('label', 'Run');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button');
    expect(button.getAttribute('aria-label')).toBe('Run');
    expect(button.querySelector('svg path')).toBeTruthy();

    for (const state of ['error', 'warn', 'doing', 'done']) {
      fixture.componentRef.setInput('state', state);
      fixture.detectChanges();
      expect(button.dataset.state).toBe(state);
      expect(button.getAttribute('aria-busy')).toBe(String(state === 'doing'));
      expect(button.querySelector('svg path')).toBeTruthy();
      tick(state === 'doing' ? 6500 : 1000);
      expect(change).not.toHaveBeenCalled();
    }
    tick(5000);
    expect(change).toHaveBeenCalledOnceWith('default');
    fixture.destroy();
  }));
});
