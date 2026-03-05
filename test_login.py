"""Quick test: verify login API. Run: python test_login.py (server must be running)"""
import urllib.request
import json

try:
    req = urllib.request.Request('http://127.0.0.1:5000/api/auth/login',
        data=json.dumps({'username': 'admin', 'password': 'admin123'}).encode(),
        headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req) as r:
        data = json.loads(r.read().decode())
        print('OK - Login works! User:', data.get('user'))
except urllib.error.HTTPError as e:
    print('HTTP', e.code, '-', e.read().decode()[:150])
except Exception as e:
    print('Error:', e)
    print('Start server first: python app.py')
