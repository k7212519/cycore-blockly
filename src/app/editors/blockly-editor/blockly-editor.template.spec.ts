import { Component, NO_ERRORS_SCHEMA, Pipe } from '@angular/core';
import { TestBed } from '@angular/core/testing';

@Pipe({name: 'translate', standalone: true})
class TranslateStub { transform() { return '库管理'; } }

@Component({
  standalone: true,
  imports: [TranslateStub],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './blockly-editor.component.html',
  styleUrl: './blockly-editor.component.scss',
})
class EditorTemplateHost {
  devmode?: string;
  developerMode = false;
  projectReady = false;
  showLibraryManager = false;
  openProjectManager = jasmine.createSpy();
  setLibraryManagerOpen = jasmine.createSpy();
}

it('renders the real library button before mode arrives and enables clicks after loading', () => {
  const fixture = TestBed.createComponent(EditorTemplateHost);
  fixture.detectChanges();
  const button = fixture.nativeElement.querySelector('.lib-mangager-btn') as HTMLButtonElement;
  expect(button.textContent?.trim()).toBe('库管理');
  expect(getComputedStyle(button).opacity).toBe('1');
  expect(button.disabled).toBeTrue();
  expect(fixture.nativeElement.querySelector('blockly-main')).toBeNull();
  button.click();
  expect(fixture.componentInstance.openProjectManager).not.toHaveBeenCalled();
  fixture.componentInstance.devmode = 'micropython';
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('blockly-main')).toBeTruthy();
  expect(button.disabled).toBeTrue();
  fixture.componentInstance.projectReady = true;
  fixture.detectChanges();
  button.click();
  expect(fixture.componentInstance.openProjectManager).toHaveBeenCalledTimes(1);
});
