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
    await page.get_by_text('AI 连接', exact=True).click()
    async with page.expect_download() as download:
        await page.get_by_text('下载 CYCORE Skill', exact=False).click()
    assert (await download.value).suggested_filename == 'cycore-professional.zip'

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
        await page.get_by_text('生成配对码', exact=True).click()
        code = await page.locator('[title=复制配对码]').inner_text()
        assert '10 分钟内有效' in await page.locator('.agent-panel').inner_text()
        await call('connect_editor', code=code)
        await page.get_by_text('断开连接', exact=True).wait_for()
        return code

    await call('connect_editor', code='bad', error='Invalid tool arguments')
    await call('get_context', error='EDITOR_OFFLINE')
    code = await pair()
    async with streamablehttp_client(base + '/mcp') as streams:
        async with ClientSession(*streams[:2]) as other:
            await other.initialize()
            assert (await other.call_tool('connect_editor', {'code': code})).isError
            assert (await other.call_tool('get_context', {})).isError
    log('single-use code and client isolation OK')
    await page.evaluate("window.oldSocket = window.testSocket; window.testSocket.close(4001)")
    await page.wait_for_function("window.testSocket !== window.oldSocket && window.testSocket.readyState === 1")
    await page.get_by_text('已连接，请保持当前页面打开', exact=True).wait_for()
    log('websocket resume OK')
    path = 'main.ino'
    args = dict(path=path)
    original = await call('read_file', **args)
    await call('apply_patch', error='未授权', revision=original['revision'], oldText='void', newText='other', **args)
    await call('compile_project', error='未授权')
    await call('read_file', path='../main.ino', error='SOURCE_NOT_FOUND')
    await page.get_by_text('断开连接', exact=True).click()
    await asyncio.sleep(.15)
    await call('connect_editor', code=code, error='expired')
    await page.get_by_text('自动应用并允许保存代码').click()
    await page.get_by_text('安装库及云编译', exact=False).click()
    await pair()
    context = await call('get_context')
    assert context['sketches'] == [path] and context['allowEdit']
    assert path in await call('list_files')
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
    assert any(lib['name'] == name for lib in await call('install_library', name=name))
    assert (await call('get_context'))['dependencies'][name]
    assert (await call('read_file', **args))['content'] == draft['content']
    patch = dict(path=path, oldText=original['content'], newText='''#include <Wire.h>
#include <BH1750.h>
BH1750 meter;
void setup() {
  Serial.begin(115200);
  Wire.begin();
  meter.begin();
}
void loop() {
  Serial.println(meter.readLightLevel());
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
    build = await call('compile_project')
    assert build['success'], str(build)[-1400:]
    log('ESP32-S3 verified', str(build)[:160])
    undo = await call('apply_patch', revision=saved['revision'], oldText='delay(1000);',
                      newText='delay(1500);', **args)
    await page.locator('.monaco-editor .view-lines').first.click(position={'x': 2, 'y': 5})
    await page.keyboard.press('Meta+z' if sys.platform == 'darwin' else 'Control+z')
    await page.wait_for_timeout(150)
    undone = await call('read_file', **args)
    assert undone['content'] == saved['content'] and not undone['dirty'], undone
    await call('save_changes', revision=undo['revision'], error='VERSION_CONFLICT', **args)
    await call('disconnect_editor')
    await page.get_by_text('生成配对码', exact=True).wait_for()
    await pair()
    await page.close()
    await asyncio.sleep(.25)
    await call('get_context', error='EDITOR_OFFLINE')
    log('browser tab close OK')


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        page = await browser.new_page(viewport={'width': 1440, 'height': 900})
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
                    assert len((await client.list_tools()).tools) >= 12
                    await run(page, client, app, base)
        finally:
            await browser.close()


asyncio.run(main())
