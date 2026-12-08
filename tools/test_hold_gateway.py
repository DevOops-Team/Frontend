#!/usr/bin/env python3
"""Linux CI smoke: real nginx auth, token isolation and same-origin writes."""
import base64
import http.server
import pathlib
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request

ROOT=pathlib.Path(__file__).resolve().parents[1]
seen=[]
class Backend(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(dict(self.headers));self.send_response(200);self.end_headers();self.wfile.write(b'{"ok":true}')
 do_POST=do_GET
 def log_message(self,*_):pass
def call(path,auth=None,origin=None,method='GET'):
 headers={}
 if auth:headers['Authorization']=auth
 if origin:headers['Origin']=origin
 request=urllib.request.Request('http://127.0.0.1:19080'+path,headers=headers,method=method)
 try:
  with urllib.request.urlopen(request,timeout=3) as response:return response.status,response.read()
 except urllib.error.HTTPError as error:return error.code,error.read()

def main():
 name='hold-gateway-smoke'
 token='a'*64
 basic='Basic '+base64.b64encode(b'operator:test-password-only').decode()
 upstream=http.server.ThreadingHTTPServer(('127.0.0.1',19081),Backend)
 threading.Thread(target=upstream.serve_forever,daemon=True).start()
 image=next(line.split()[1] for line in (ROOT/'Dockerfile').read_text().splitlines() if line.startswith('FROM nginx'))
 try:
  with tempfile.TemporaryDirectory() as folder:
   root=pathlib.Path(folder)
   template=(ROOT/'nginx.conf.template').read_text().replace('listen 8080;','listen 19080;')
   for key,value in {'BACKEND_URL':'http://127.0.0.1:19081','NGINX_LOCAL_RESOLVERS':'127.0.0.1',
     'HOLD_OPERATOR_TOKEN':token,'HOLD_PUBLIC_ORIGIN':'https://devoops.site'}.items():
    template=template.replace('${'+key+'}',value)
   (root/'default.conf').write_text(template)
   hashed=subprocess.run(['openssl','passwd','-apr1','-stdin'],input='test-password-only\n',text=True,capture_output=True,check=True).stdout.strip()
   (root/'htpasswd').write_text('operator:'+hashed+'\n')
   for file in root.iterdir():file.chmod(0o644)
   subprocess.run(['docker','run','-d','--name',name,'--network','host',
    '-v',str(root/'default.conf')+':/etc/nginx/conf.d/default.conf:ro',
    '-v',str(root/'htpasswd')+':/etc/hold-operator/htpasswd:ro',
    '-v',str(ROOT/'public/operator-login.html')+':/usr/share/nginx/html/operator-login.html:ro',image],
    check=True,capture_output=True,text=True)
   for _ in range(30):
    try:
     if call('/api/admin/holds/login')[0]==401:break
    except (urllib.error.URLError,TimeoutError):pass
    time.sleep(.2)
   assert call('/api/admin/holds/original')[0]==401
   assert call('/api/admin/holds/original',auth='Bearer '+token)[0]==401
   status,body=call('/api/admin/holds/login',auth=basic)
   assert status==200 and token.encode() not in body
   assert call('/api/admin/holds/original',auth=basic)[0]==200
   assert seen[-1].get('Authorization')=='Bearer '+token
   assert seen[-1].get('X-Hold-Operator')=='operator'
   assert call('/api/admin/holds/original/requests',auth=basic,method='POST')[0]==403
   assert call('/api/admin/holds/original/requests',auth=basic,origin='https://evil.example',method='POST')[0]==403
   assert call('/api/admin/holds/original/requests',auth=basic,origin='https://devoops.site',method='POST')[0]==200
   print('HOLD gateway authentication, token isolation and origin checks passed')
 finally:
  subprocess.run(['docker','rm','-f',name],capture_output=True)
  upstream.shutdown()
if __name__=='__main__':main()
