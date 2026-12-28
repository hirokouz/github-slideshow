#!/usr/bin/env python3
"""公開用ZIPを作り、検査に合格したものだけに新しい番号を付けて置く
usage: python3 tools/release.py [--dry-run]      要: pip install fonttools brotli、Node と playwright
番号は、置き場所にあるZIPの一番大きい番号 + 1。同じ名前があれば止まり、上書きしない。
検査（tools/check/check.js）に不合格なら、ZIPは置かない。"""
import datetime, glob, os, re, subprocess, sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.environ.get('RELEASE_DIR','/mnt/project-files/game-release/')
def number(p):
    m=re.search(r'yokozuna-web-\d{8}(?:-(\d+))?\.zip$',p);return int(m[1] or 1) if m else 0
def main():
    old=sorted(glob.glob(os.path.join(OUT,'yokozuna-web-*.zip')),key=number)
    n=number(old[-1])+1 if old else 1
    today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y%m%d')
    dst=os.path.join(OUT,f'yokozuna-web-{today}-{n}.zip')
    subprocess.run([sys.executable,os.path.join(ROOT,'tools','build_meguring.py'),'embed'],check=True)
    src=os.path.join(ROOT,'yokozuna-web.zip')
    cmd=['node',os.path.join(ROOT,'tools','check','check.js'),src]+(['--prev',old[-1]] if old else [])
    if subprocess.run(cmd).returncode:sys.exit('検査に不合格。ZIPは置いていません')
    if '--dry-run' in sys.argv:print('合格（置いていません）:',dst);return
    with open(src,'rb') as a,open(dst,'xb') as b:b.write(a.read())   # 'x': an existing file is never overwritten
    print('置きました:',dst)
if __name__=='__main__':main()
