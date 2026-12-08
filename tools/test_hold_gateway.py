#!/usr/bin/env python3
"""Real nginx smoke: Backend session gate, cookie forwarding, no Basic/token bypass."""
import http.server
import pathlib
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
seen = []
class Backend(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append((self.path, dict(self.headers)))
  cookie = self.headers.get('Cookie')
  authenticated = cookie in ('devoops_operator=test-session', 'devoops_operator=user-session')
  forbidden = cookie == 'devoops_operator=user-session' and (self.path == '/api/auth/operator-session' or self.path.startswith('/api/admin/'))
  self.send_response(403 if forbidden else 200 if authenticated else 401)
  self.end_headers()
  self.wfile.write(b'{"username":"admin","role":"operator"}' if authenticated else b'{}')
 def log_message(self, *_): pass
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self, *args): return None

def call(path, cookie=None, authorization=None):
 headers = {}
 if cookie: headers['Cookie'] = cookie
 if authorization: headers['Authorization'] = authorization
 headers['X-Hold-Operator'] = 'spoofed'
 request = urllib.request.Request('http://127.0.0.1:19080' + path, headers=headers)
 try:
  with urllib.request.build_opener(NoRedirect).open(request, timeout=3) as response:
   return response.status, response.read(), response.headers
 except urllib.error.HTTPError as error:
  return error.code, error.read(), error.headers

def main():
 name = 'operator-session-gateway-smoke'
 upstream = http.server.ThreadingHTTPServer(('127.0.0.1', 19081), Backend)
 threading.Thread(target=upstream.serve_forever, daemon=True).start()
 image = next(line.split()[1] for line in (ROOT/'Dockerfile').read_text().splitlines() if line.startswith('FROM nginx'))
 try:
  with tempfile.TemporaryDirectory() as folder:
   root = pathlib.Path(folder)
   template = (ROOT/'nginx.conf.template').read_text().replace('listen 8080;', 'listen 19080;')
   for key, value in {'BACKEND_URL':'http://127.0.0.1:19081', 'NGINX_LOCAL_RESOLVERS':'127.0.0.1'}.items():
    template = template.replace('${'+key+'}', value)
   (root/'default.conf').write_text(template)
   (root/'index.html').write_text('test-spa-shell')
   for file in root.iterdir(): file.chmod(0o644)
   subprocess.run(['docker','run','-d','--name',name,'--network','host',
    '-v',str(root/'default.conf')+':/etc/nginx/conf.d/default.conf:ro',
    '-v',str(root/'index.html')+':/usr/share/nginx/html/index.html:ro',image],check=True,capture_output=True,text=True)
   for _ in range(30):
    try:
     if call('/api/auth/session')[0] == 401: break
    except (urllib.error.URLError, TimeoutError): pass
    time.sleep(.2)
   status, _, headers = call('/admin')
   assert status == 302 and headers['Location'].endswith('/login')
   assert call('/admin', authorization='Basic YWRtaW46cGFzcw==')[0] == 302
   assert call('/api/admin/gpus')[0] == 401
   assert call('/api/admin/holds/original', authorization='Bearer old-gateway-token')[0] == 401
   assert call('/api/auth/session', cookie='devoops_operator=user-session')[0] == 200
   assert call('/admin', cookie='devoops_operator=user-session')[0] == 403
   assert call('/admin/nested', cookie='devoops_operator=user-session')[0] == 403
   assert call('/api/admin/gpus', cookie='devoops_operator=user-session')[0] == 403
   assert call('/admin', cookie='devoops_operator=test-session')[0] == 200
   assert call('/api/admin/holds/original', cookie='devoops_operator=test-session')[0] == 200
   assert seen[-1][1].get('Cookie') == 'devoops_operator=test-session'
   assert not seen[-1][1].get('Authorization') and not seen[-1][1].get('X-Hold-Operator')
   assert call('/_operator_session', cookie='devoops_operator=test-session')[0] == 404
   print('Backend session gate and credential isolation passed')
 finally:
  subprocess.run(['docker','rm','-f',name],capture_output=True)
  upstream.shutdown()
if __name__ == '__main__': main()
