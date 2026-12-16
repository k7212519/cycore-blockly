"""Run via AgentBridgeE2ETest. The API runs on the isolated Spring test server."""
import asyncio
from datetime import timedelta
import json
import os
import sys
import httpx

from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client
from playwright.async_api import async_playwright


def log(*parts):
    print(*parts, file=sys.stderr, flush=True)


async def setup(page, port):
    page.set_default_timeout(15000)
    page.on('pageerror', lambda error: log('pageerror', str(error)[:300]))
    page.on('console', lambda msg: log('console', msg.text[:250]) if msg.type == 'error' or msg.text.startswith('test-ws-close') else None)
    await page.add_init_script(f"""
        window.__EDA_API_BASE_URL__ = 'http://127.0.0.1:{port}';
        sessionStorage.setItem('eda_token', '{os.environ["TEST_LOGIN"]}');
        sessionStorage.setItem('userId', '{sys.argv[2]}');
    """)
    await page.add_init_script("""
        window.WebSocket = class extends WebSocket {
            constructor(...args) {
                super(...args);
                if (this.url.endsWith('/agent/ws')) {
                    window.testSocket = this;
                    this.addEventListener('close', event => console.debug('test-ws-close', event.code));
                }
            }
        };
    """)


async def run(page, client, app, base):
    await page.goto(f'{app}/#/main/code-editor?projectId={sys.argv[1]}', wait_until='networkidle')
    assert 'bridge_test' in await page.locator('body').inner_text()
    await page.locator('.monaco-editor .view-lines').first.wait_for()
    trigger = page.get_by_role('button', name='AI 连接', exact=True)
    panel = page.locator('.agent-panel')
    shots = os.getenv('CYCORE_E2E_SHOTS')

    async def capture(name):
        if shots:
            await page.screenshot(path=os.path.join(shots, name + '.png'))

    await trigger.wait_for()
    assert await page.locator('.professional-panel-tabs button').all_text_contents() == ['文件', '库']
    assert await page.locator('.professional-panel-tabs button.active').inner_text() == '文件'
    await page.locator('.left-box app-file-tree').wait_for()
    sidebar = page.locator('nz-sider:has(.professional-panel-tabs)')
    tabs = page.locator('.professional-panel-tabs')
    actions = page.locator('app-header .project-actions')
    edge = await actions.bounding_box()
    side = await sidebar.bounding_box()
    log('sidebar and project actions', side, edge)
    await page.locator('.ant-message-notice').last.wait_for(state='hidden')
    await capture('files')
    assert side['y'] == 0 and side['width'] > 167
    menu = await page.locator('app-header .menu-pill').bounding_box()
    right_gap = side['x'] + side['width'] - edge['x'] - edge['width']
    assert abs(right_gap - (menu['x'] - side['x'])) <= 1
    tree = page.locator('.left-box app-file-tree')
    await tree.get_by_text('main.ino', exact=True).click()
    assert (await tree.locator('.file-explorer-header').inner_text()).strip() == '项目文件'
    await tree.get_by_text('helper.h', exact=True).click(modifiers=['Control'])
    assert (await tree.locator('.file-explorer-header').inner_text()).strip() == '项目文件'
    assert (await tabs.bounding_box())['y'] >= edge['y'] + edge['height']
    await actions.locator('button').first.hover()
    await page.wait_for_function("document.querySelector('.project-action').offsetWidth > 90")
    assert await sidebar.bounding_box() == side
    await page.mouse.move(300, 200)
    await page.locator('.professional-panel-tabs').get_by_text('库', exact=True).click()
    library = page.locator('app-professional-library-reference')
    await library.wait_for()
    manager = library.get_by_role('button', name='库管理', exact=True)
    assert (await manager.bounding_box())['height'] >= 36
    await library.get_by_role('button', name='刷新库列表').click()
    await library.locator('.state-line').wait_for(state='hidden')
    await tabs.evaluate('(el) => Promise.all(el.getAnimations({subtree:true}).map(a => a.finished))')
    await page.mouse.move(300, 200)
    await capture('libraries')
    await manager.click()
    await page.locator('app-lib-manager input[name=library-search]').wait_for()
    await page.locator('app-lib-manager .header .btn').first.click()
    await page.locator('app-lib-manager').wait_for(state='hidden')
    await page.locator('.professional-panel-tabs').get_by_text('文件', exact=True).click()
    assert await page.locator('.serial-selector + .agent-toolbox .agent-trigger').count() == 1
    await page.context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=app)
    await trigger.click()
    await panel.wait_for()
    assert await panel.get_by_role('checkbox').count() == 0
    await page.locator('.ant-message-notice').last.wait_for(state='hidden')
    await capture('install')
    await panel.get_by_text('复制安装指令').click()
    await panel.get_by_text('指令已复制').wait_for()
    instruction = await page.evaluate('navigator.clipboard.readText()')
    assert base + '/mcp' in instruction and 'Streamable HTTP' in instruction and '认证选择无' in instruction
    assert app + '/assets/cycore-professional.zip' in instruction and 'SKILL.md' in instruction
    assert os.environ['TEST_LOGIN'] not in instruction
    async with page.expect_download() as download:
        await panel.get_by_text('下载 Skill').click()
    assert (await download.value).suggested_filename == 'cycore-professional.zip'
    await panel.get_by_text('生成配对码', exact=True).click()
    await panel.get_by_text('确认并生成配对码', exact=True).wait_for()
    assert '删除文件' in await panel.inner_text() and '未保存的草稿' in await panel.inner_text()
    await capture('consent')
    await panel.get_by_text('取消', exact=True).click()
    assert not await page.evaluate('Boolean(window.testSocket)')
    await page.keyboard.press('Escape')
    await panel.wait_for(state='hidden')
    await page.set_viewport_size({'width': 690, 'height': 680})
    await trigger.click()
    await panel.wait_for()
    rect = await panel.bounding_box()
    assert rect['x'] >= 0 and rect['x'] + rect['width'] <= 690
    assert (await sidebar.bounding_box())['width'] == side['width']
    await capture('compact')
    await page.evaluate("Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })")
    await panel.get_by_text('复制安装指令').click()
    assert await panel.locator('textarea').input_value() == instruction
    await page.evaluate("delete navigator.clipboard")
    await trigger.click()
    await panel.wait_for(state='hidden')
    await page.set_viewport_size({'width': 1440, 'height': 900})
    await page.locator('app-header .theme-toggle:visible').click()
    await trigger.click()
    await panel.wait_for()
    await capture('light')
    await panel.get_by_text('生成配对码', exact=True).click()
    await page.keyboard.press('Escape')
    await panel.wait_for(state='hidden')
    assert not await page.evaluate('Boolean(window.testSocket)')
    await page.locator('app-header .theme-toggle:visible').click()
    await trigger.click()
    log('header placement, install instruction, permission cancellation and compact layout OK')

    async def call(tool, error=None, **args):
        result = await client.call_tool(tool, args, read_timeout_seconds=timedelta(seconds=320))
        text = result.content[0].text
        log(tool, 'rejected' if result.isError else 'ok')
        if error:
            assert result.isError and error in text, text[:300]
            return
        assert not result.isError, text[:500]
        return json.loads(text)

    async def pair():
        await panel.get_by_text('生成配对码', exact=True).click()
        await panel.get_by_text('确认并生成配对码', exact=True).click()
        code = await page.locator('[title=复制配对码]').inner_text()
        assert '10 分钟内有效' in await page.locator('.agent-panel').inner_text()
        await panel.locator('[title=复制配对码]').click()
        assert (await page.evaluate('navigator.clipboard.readText()')) == code
        await call('connect_editor', code=code)
        await page.get_by_text('断开连接', exact=True).wait_for()
        return code

    await call('connect_editor', code='bad', error='Invalid tool arguments')
    await call('get_context', error='EDITOR_OFFLINE')
    code = await pair()
    await capture('connected')
    permissions = await call('get_context')
    assert all(permissions[key] for key in ['allowEdit', 'allowDelete', 'allowBuild'])
    async with streamablehttp_client(base + '/mcp') as streams:
        async with ClientSession(*streams[:2]) as other:
            await other.initialize()
            assert (await other.call_tool('connect_editor', {'code': code})).isError
            assert (await other.call_tool('get_context', {})).isError
    log('single-use code and client isolation OK')
    await page.evaluate("window.oldSocket = window.testSocket; window.testSocket.close(4001)")
    await page.wait_for_function("window.testSocket !== window.oldSocket && window.testSocket.readyState === 1")
    await page.get_by_text('请保持当前页面打开。', exact=True).wait_for()
    log('websocket resume OK')
    path = 'main.ino'
    args = dict(path=path)
    original = await call('read_file', **args)
    await call('read_file', path='../main.ino', error='SOURCE_NOT_FOUND')
    await page.get_by_text('断开连接', exact=True).click()
    await asyncio.sleep(.15)
    await call('connect_editor', code=code, error='expired')
    await pair()
    context = await call('get_context')
    assert context['sketches'] == [path] and context['allowEdit']
    assert path in await call('list_files')
    assert context['allowDelete'] and context['allowBuild']
    await page.locator('.professional-panel-tabs').get_by_text('文件', exact=True).click()
    await page.locator('app-file-tree').get_by_text('main.ino', exact=True).first.wait_for()
    await call('create_directory', path='drivers/empty')
    await page.locator('app-file-tree').get_by_text('drivers', exact=True).first.wait_for()
    tree = await call('list_project_tree', path='drivers')
    assert tree['items'][0]['path'] == 'drivers/empty' and tree['items'][0]['directory']
    await call('create_file', path='drivers/config.h', content='#pragma once')
    await call('create_file', path='drivers/config.h', error='ALREADY_EXISTS')
    await call('create_file', path='../bad.h', error='INVALID_PATH')
    await call('create_file', path='node_modules/secret.h', error='PROTECTED_PATH')
    assert (await call('read_file', path='drivers/config.h'))['content'] == '#pragma once'
    await call('move_path', path='drivers/config.h', destination='drivers/empty/options.h')
    await call('move_path', path='drivers/empty', destination='drivers/src')
    assert (await call('read_file', path='drivers/src/options.h'))['content'] == '#pragma once'
    await call('delete_path', path='drivers', error='DIRECTORY_NOT_EMPTY')
    await call('delete_path', path='drivers', recursive=True)
    assert 'drivers/src/options.h' not in await call('list_files')
    await call('create_file', path='B.ino', content='#include "GaugeApi.h"\nint tabValue() { return readGauge() + OFFSET; }')
    await call('create_file', path='A.ino', content='constexpr int OFFSET = BASE + 1;')
    await call('create_file', path='GaugeApi.h', content='#pragma once\nint readGauge();')
    await call('create_file', path='main.cpp', content='''#include "GaugeApi.h"
extern "C" int rawGauge();
static int localValue() { return 3; }
int readGauge() { return rawGauge() + localValue(); }
''')
    await call('create_file', path='sensor.c', content='int rawGauge(void) { return 42; }')
    await call('create_file', path='examples/Ignore.ino', content='#error NESTED_SKETCH')
    multi = await call('get_context')
    assert multi['entrySketch'] == 'main.ino' and multi['sketches'][:3] == ['main.ino', 'A.ino', 'B.ino']
    await call('upload_library', name='Incomplete', files=[dict(path='src/Only.cpp', content='')], error='头文件')
    await call('list_project_tree', path='Incomplete', error='DIRECTORY_NOT_FOUND')
    files = [
        dict(path='src/LocalGauge.h', content='#pragma once\nint sampleGauge();\n'),
        dict(path='src/LocalGauge.cpp', content='#include "LocalGauge.h"\n#include "detail/Value.h"\nint sampleGauge() { return GAUGE_SAMPLE; }\n'),
        dict(path='src/detail/Value.h', content='#pragma once\n#define GAUGE_SAMPLE 42\n'),
        dict(path='library.properties', content='name=LocalGauge\nversion=1.0.0\narchitectures=*\n')]
    result = await call('upload_library', name='LocalGauge', files=files)
    assert result['path'] == 'LocalGauge' and result['fileCount'] == len(files)
    assert 'GAUGE_SAMPLE' in (await call('read_file', path='LocalGauge/src/detail/Value.h'))['content']
    await call('upload_library', name='LocalGauge', files=files, error='ALREADY_EXISTS')
    log('file operations and custom library import OK')
    categories = await call('search_libraries')
    assert sum(c['count'] for c in categories) >= 500
    log('Catalog', len(categories), sum(c['count'] for c in categories))
    page1 = await call('search_libraries', category='light')
    page2 = await call('search_libraries', category='light', page=2)
    assert len(page1['items']) == 12 and page2['items']
    assert not set(x['name'] for x in page1['items']).intersection(x['name'] for x in page2['items'])
    items = await call('search_libraries', category='light', keyword='BH1750')
    name = '@aily-project/lib-bh1750'
    assert items['items'][0]['name'] == name and 'description' not in items['items'][0]
    details = await call('inspect_library', name=name)
    header = next(p for p in details['files'] if p.endswith('/BH1750.h'))
    assert 'readLightLevel' in (await call('read_library_file', name=name, path=header))['content']
    assert 'BH1750' in (await call('read_library_file', name=name, path='readme_ai.md'))['content']
    assert 'BH1750' in (await call('read_library_file', name=name, path=header[:-1] + 'cpp'))['content']
    assert (await call('read_file', path='helper.h'))['content'] == '#pragma once'
    assert (await call('get_context'))['activeFile'] == path
    await page.locator('.monaco-editor .view-lines').first.click(position={'x': 2, 'y': 5})
    await page.keyboard.press('Home')
    await page.keyboard.insert_text('// user draft\n')
    await page.wait_for_timeout(200)
    draft = await call('read_file', **args)
    assert 'user draft' in draft['content'] and draft['dirty'], draft
    await call('compile_project', error='UNSAVED_FILES')
    await call('move_path', path=path, destination='renamed.ino', error='UNSAVED_FILES')
    await call('delete_path', path=path, error='UNSAVED_FILES')
    assert any(lib['name'] == name for lib in await call('install_library', name=name))
    assert (await call('get_context'))['dependencies'][name]
    assert (await call('read_file', **args))['content'] == draft['content']
    patch = dict(path=path, oldText=original['content'], newText='''#include <Wire.h>
#include <BH1750.h>
#include <LocalGauge.h>
BH1750 meter;
constexpr int BASE = 10;
static int localValue() { return 5; }
void setup() {
  Serial.begin(115200);
  Wire.begin();
  meter.begin();
}
void loop() {
  Serial.println(meter.readLightLevel());
  Serial.println(sampleGauge());
  Serial.println(tabValue() + localValue());
  delay(1000);
}
''')
    await call('apply_patch', error='VERSION_CONFLICT', revision=original['revision'], **patch)
    changed = await call('apply_patch', revision=draft['revision'], **patch)
    await page.get_by_text('readLightLevel', exact=False).first.wait_for()
    await call('save_changes', revision=draft['revision'], error='VERSION_CONFLICT', **args)
    bad = await call('apply_patch', revision=changed['revision'], oldText='meter.begin();',
                     newText='#error BRIDGE_DIAGNOSTIC', **args)
    await call('save_changes', revision=bad['revision'], **args)
    failed = await call('compile_project')
    assert not failed['success'] and 'BRIDGE_DIAGNOSTIC' in str(failed), str(failed)[-600:]
    fixed = await call('apply_patch', revision=bad['revision'], oldText='#error BRIDGE_DIAGNOSTIC',
                       newText='meter.begin();', **args)
    await call('save_changes', revision=fixed['revision'], **args)
    saved = await call('read_file', **args)
    assert not saved['dirty'] and 'user draft' in saved['content']
    await call('create_file', path='unused.cpp', content='#error UNUSED_UNIT_CHECK')
    unused = await call('compile_project')
    assert not unused['success'] and 'UNUSED_UNIT_CHECK' in str(unused) and 'unused.cpp' in str(unused), str(unused)[-2200:]
    await call('delete_path', path='unused.cpp')
    build = await call('compile_project')
    assert build['success'], str(build)[-1400:]
    assert 'LocalGauge' in build['manualLibraryPaths'], build
    log('ESP32-S3 verified', str(build)[:160])
    async with page.expect_response(lambda r: r.url.endswith('/compile') and r.request.method == 'POST',
                                    timeout=180000) as response:
        await page.locator('.header-tools app-act-btn').first.click()
    web_build = (await (await response.value).json())['data']
    assert web_build['success'], web_build['text']
    log('toolbar multi-file compilation OK')
    undo = await call('apply_patch', revision=saved['revision'], oldText='delay(1000);',
                      newText='delay(1500);', **args)
    await page.locator('.monaco-editor .view-lines').first.click(position={'x': 2, 'y': 5})
    await page.keyboard.press('Meta+z' if sys.platform == 'darwin' else 'Control+z')
    await page.wait_for_timeout(150)
    undone = await call('read_file', **args)
    assert undone['content'] == saved['content'] and not undone['dirty'], undone
    await call('save_changes', revision=undo['revision'], error='VERSION_CONFLICT', **args)
    await call('disconnect_editor')
    await trigger.click()
    await panel.get_by_text('生成配对码', exact=True).wait_for()
    await pair()
    handle = await sidebar.locator('nz-resize-handle').bounding_box()
    await page.mouse.move(handle['x'] + handle['width'] / 2, 250)
    await page.mouse.down()
    await page.mouse.move(handle['x'] + 60, 250, steps=6)
    await page.mouse.up()
    assert (await sidebar.bounding_box())['width'] > side['width'] + 40
    await page.close()
    await asyncio.sleep(.25)
    await call('get_context', error='EDITOR_OFFLINE')
    log('browser tab close OK')


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        page = await browser.new_page(locale=os.getenv('CYCORE_E2E_LOCALE', 'zh-CN'), viewport={'width': 1440, 'height': 900})
        app = os.getenv('CYCORE_E2E_APP_URL', 'http://localhost:4200')
        port = 18790
        base = f'http://127.0.0.1:{port}'
        try:
            await setup(page, port)
            async with httpx.AsyncClient() as http:
                assert (await http.post(base + '/mcp', headers={'Origin': 'https://example.org'})).status_code == 403
                assert (await http.post(base + '/mcp', headers={'Mcp-Session-Id': 'unknown'})).status_code == 404
            async with streamablehttp_client(base + '/mcp', timeout=320) as streams:
                async with ClientSession(*streams[:2]) as client:
                    await client.initialize()
                    assert streams[2]()
                    assert len((await client.list_tools()).tools) >= 18
                    await run(page, client, app, base)
        finally:
            await browser.close()


asyncio.run(main())
