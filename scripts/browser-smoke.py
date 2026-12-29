"""Smoke-test the checked-in offline sample in Chromium. No external packages."""
import html
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

APP = 'StatementCheck'
CASE = """set('search','04/06/2026'); check(get('body').querySelectorAll('tr').length===1);"""
browser = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium')
if not browser:
    raise SystemExit('Set CHROME to a Chrome or Chromium executable.')
source = Path(APP+'.html').read_text(encoding='utf-8')
probe = """
<script>
window.addEventListener('load', () => {
  const get = id => document.getElementById(id);
  const set = (id,value,event='input') => {
    get(id).value = value;
    get(id).dispatchEvent(new Event(event,{bubbles:true}));
  };
  function check(ok) { if (!ok) throw Error('Unexpected sample state'); }
  try {
    check(document.querySelector('h1').innerText.trim().length > 0);
    check(document.documentElement.scrollWidth <= innerWidth + 1);
    __PROBE__
    check(document.documentElement.scrollWidth <= innerWidth + 1);
    parent.document.body.dataset.smoke = 'passed-' + innerWidth;
  } catch(e) { parent.document.body.dataset.failure = e.message; }
});
</script>""".replace('__PROBE__', CASE)
for width in (360, 768, 1366):
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp)/'example.html'
        frame = html.escape(source + probe, quote=True)
        file.write_text(f'<body><iframe style="border:0;width:{width}px;height:800px" srcdoc="{frame}"></iframe>', encoding='utf-8')
        args = [browser,'--headless','--disable-gpu','--no-first-run','--disable-background-networking',
                '--user-data-dir='+tmp+'/profile','--window-size=1500,900',
                '--virtual-time-budget=1200','--dump-dom',file.as_uri()]
        result = subprocess.run(args, capture_output=True, text=True, timeout=40)
        if result.returncode or f'data-smoke="passed-{width}"' not in result.stdout:
            detail = result.stdout.partition('data-failure="')[2].split('"')[0]
            raise SystemExit(f'{APP} {width}px failed. {detail} {result.stderr[-300:]}')
        print(APP,width,'OK')
