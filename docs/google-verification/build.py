from pathlib import Path
from html import escape
import json
root = Path(__file__).resolve().parent
copy = json.loads((root.parents[1]/'apps/mobile/src/features/legal/copy.json').read_text())
def page(file, title, body):
    (root/'site'/file).write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} | Hoosh</title>
<style>
body{{background:#fff1dc;color:#402a05;font:1.125rem/1.6 system-ui;margin:auto;padding:5vw;max-width:42rem}}
header,footer{{display:flex;flex-wrap:wrap;align-items:center;gap:1rem;padding:1.2rem 0;border-block:1px solid #e4cfaf}}
header a:first-child{{font-size:1.6rem;text-decoration:none;display:flex;align-items:center;gap:.6rem;margin-right:auto}}
img{{border-radius:14px}}a,h2{{color:#006747;font-weight:700}}h1{{font-size:clamp(2rem,7vw,4rem);line-height:1.1;letter-spacing:-.045em}}
p{{white-space:pre-line;overflow-wrap:anywhere}}main{{margin:3rem 0}}aside{{background:#fffbf5;padding:1rem 1.4rem;border-radius:20px}}
</style><header><a href="index.html"><img src="logo.png" width="48" alt="">Hoosh</a>
<a href="privacy.html">Privacy Policy</a><a href="terms.html">Terms of Use</a></header>
<main><h1>{title}</h1>{body}</main><footer><a href="mailto:hoosh.app.ai@gmail.com">hoosh.app.ai@gmail.com</a><a href="index.html">Home</a></footer></html>""")
page('index.html','Pause the scroll. Make time for your plans.',"""
<p>Hoosh helps adults set limits on distracting apps. Choose your apps, set a session length and get a gentle reminder to step away for a real-world activity. Hoosh is for ages 18 and up. Features vary by platform.</p>
<aside><h2>Reminders that fit your day</h2>
<p>Connect Google Calendar to see a nudge about an upcoming or ongoing event. On iOS, Hoosh reads your calendar list to find your primary and selected calendars. Connect Google Tasks separately to see unfinished tasks during a session.</p>
<p>Both connections are optional and read-only. Your phone uses event titles, times and task information to personalize reminders. Titles may appear in notifications.</p></aside>
<h2>Optional AI wording on iOS</h2><p>Choose built-in suggestions or opt in to wording from OpenAI. You can change your choice in Settings.</p>
<h2>You control access</h2><p>Use Hoosh Settings to manage connections. You can also remove Hoosh from your <a href="https://myaccount.google.com/connections">Google Account connections</a>. See our <a href="privacy.html">Privacy Policy</a> for data handling and deletion requests.</p>""")
for title,file in [('Privacy Policy','privacy.html'),('Terms of Use','terms.html')]:
    body=''
    for kind,value in copy[title]:
        tag='h2' if kind=='h2' else 'p'
        body+=f'<{tag}>{escape(value)}</{tag}>'
    page(file,title,body)
for path in (root/'site').glob('*.html'):
    import re
    for url in re.findall(r'(?:href|src)="([^"]+)"',path.read_text()):
        if ':' not in url: assert (path.parent/url).is_file(),url
