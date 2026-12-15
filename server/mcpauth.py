"""OAuth 2.1 sign-in for the Dejoiy Mail connector (Claude and other MCP clients reach a mailbox without its password).

The person signs in on Dejoiy Mail's own page (password and passkey, as always), sees what the app asks for and
allows it. The app then holds a short-lived access token and a refresh token; this server keeps only their SHA-256
hashes. Public clients only (PKCE S256, no client secret), registered by Dynamic Client Registration (RFC 7591),
and only Claude's own return addresses are accepted: https://claude.ai/api/mcp/auth_callback and the loopback
address Claude Code uses on any port.

Stands alone (standard library only):
    auth = McpAuth(Path(data_dir) / 'mcp-oauth.json', 'https://mail.dejoiy.com')
    auth.register(json_body)                 -> client metadata (201)
    req = auth.start(query)                  -> id of a waiting sign-in (raises OAuthError)
    auth.approve(req, user, scopes) / auth.deny(req)  -> the URL to send the browser back to
    auth.token(form)                         -> token response (raises OAuthError)
    grant = auth.check(bearer)               -> {'email','name','admin','scopes',...} or None
"""
import base64, hashlib, hmac, json, os, re, secrets, threading, time, urllib.parse
from pathlib import Path

SCOPES = {
    'mail.read': 'Search and read your mail',
    'mail.draft': 'Write drafts in your Drafts folder',
    'mail.send': 'Send a draft from your mailbox',
}
CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
LOOPBACK = re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d{1,5})?(/[^\s?#]*)$')
ACCESS_SECONDS = 3600
REFRESH_SECONDS = 30 * 86400        # a refresh token not used for 30 days dies
GRANT_SECONDS = 90 * 86400          # after 90 days the person signs in and allows it again
CODE_SECONDS = 300
PENDING_SECONDS = 900
MAX_CLIENTS = 500
TOKEN = re.compile(r'^(dmo|dmr)_([0-9a-f]{16})_([A-Za-z0-9_-]{43})$')
REQ = re.compile(r'^[A-Za-z0-9_-]{32}$')


class OAuthError(Exception):
    """error is the RFC 6749 code; redirect is set when the browser may be sent back to the client with it."""
    def __init__(self, error, description='', status=400, redirect=None):
        super().__init__(description or error)
        self.error, self.description, self.status, self.redirect = error, description, status, redirect


def digest(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def redirect_ok(registered, given):
    """Exact match, or the same loopback path on any port (RFC 8252 7.3), which Claude Code needs."""
    if given in registered: return True
    m = LOOPBACK.match(given or '')
    if not m: return False
    for r in registered:
        n = LOOPBACK.match(r)
        if n and n.group(1) == m.group(1) and n.group(3) == m.group(3): return True
    return False


def with_query(url, params):
    parts = urllib.parse.urlsplit(url)
    query = '&'.join(x for x in (parts.query, urllib.parse.urlencode(params)) if x)
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, query, ''))


class McpAuth:
    def __init__(self, path, origin, clock=time.time):
        self.path, self.clock = Path(path), clock
        self.origin = origin.rstrip('/')
        self.resource = self.origin + '/mcp'
        self.lock = threading.Lock()
        self.pending = {}      # request id -> authorize request waiting for the person
        self.codes = {}        # code hash -> what the code was issued for (single use, 5 minutes)
        try: self.data = json.loads(self.path.read_text())
        except (OSError, ValueError): self.data = {}
        self.data.setdefault('clients', {}); self.data.setdefault('grants', {})

    def save(self):
        tmp = self.path.with_suffix('.tmp')
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'w') as handle: json.dump(self.data, handle)
        os.replace(tmp, self.path)

    # ---- discovery ----
    def server_metadata(self):
        o = self.origin
        return {'issuer': o, 'authorization_endpoint': o + '/oauth/authorize', 'token_endpoint': o + '/oauth/token',
                'registration_endpoint': o + '/oauth/register', 'revocation_endpoint': o + '/oauth/revoke',
                'response_types_supported': ['code'], 'grant_types_supported': ['authorization_code', 'refresh_token'],
                'code_challenge_methods_supported': ['S256'], 'token_endpoint_auth_methods_supported': ['none'],
                'revocation_endpoint_auth_methods_supported': ['none'], 'scopes_supported': list(SCOPES),
                'authorization_response_iss_parameter_supported': True}

    def resource_metadata(self):
        return {'resource': self.resource, 'authorization_servers': [self.origin], 'scopes_supported': list(SCOPES),
                'bearer_methods_supported': ['header'], 'resource_name': 'Dejoiy Mail'}

    def challenge(self):
        """The WWW-Authenticate value for a call without a live token."""
        return f'Bearer resource_metadata="{self.origin}/.well-known/oauth-protected-resource", scope="{" ".join(SCOPES)}"'

    # ---- dynamic client registration ----
    def register(self, meta):
        if not isinstance(meta, dict): raise OAuthError('invalid_client_metadata', 'JSON object required')
        uris = meta.get('redirect_uris')
        if not isinstance(uris, list) or not 1 <= len(uris) <= 5 or not all(isinstance(u, str) for u in uris):
            raise OAuthError('invalid_redirect_uri', 'Give 1 to 5 redirect_uris.')
        for u in uris:
            if u != CLAUDE_CALLBACK and not LOOPBACK.match(u):
                raise OAuthError('invalid_redirect_uri', 'Only Claude can connect to Dejoiy Mail: ' + CLAUDE_CALLBACK + ' or a loopback address.')
        method = meta.get('token_endpoint_auth_method', 'none')
        if method != 'none': raise OAuthError('invalid_client_metadata', 'Only public clients (token_endpoint_auth_method "none") are supported.')
        grants = meta.get('grant_types') or ['authorization_code', 'refresh_token']
        if not isinstance(grants, list) or 'authorization_code' not in grants:
            raise OAuthError('invalid_client_metadata', 'grant_types must include authorization_code.')
        name = str(meta.get('client_name') or 'MCP client')[:80]
        name = ''.join(c for c in name if ord(c) >= 32)
        now = int(self.clock())
        with self.lock:
            clients = self.data['clients']
            if len(clients) >= MAX_CLIENTS:   # forget clients that never finished a sign-in, oldest first
                idle = sorted((c['created'], cid) for cid, c in clients.items() if not c.get('used'))
                for _, cid in idle[:max(1, len(clients) - MAX_CLIENTS + 1)]: clients.pop(cid)
                if len(clients) >= MAX_CLIENTS: raise OAuthError('temporarily_unavailable', 'Too many registered clients.', 503)
            cid = 'dmc_' + secrets.token_hex(12)
            clients[cid] = {'name': name, 'redirect_uris': uris, 'created': now, 'used': None}
            self.save()
        return {'client_id': cid, 'client_id_issued_at': now, 'client_name': name, 'redirect_uris': uris,
                'token_endpoint_auth_method': 'none', 'grant_types': ['authorization_code', 'refresh_token'],
                'response_types': ['code']}

    # ---- the authorize step ----
    def start(self, q):
        """Checks an authorize request. Errors that must not go back to an unchecked address have no redirect."""
        get = lambda k: q.get(k, '') if isinstance(q.get(k, ''), str) else ''
        client = self.data['clients'].get(get('client_id'))
        if not client: raise OAuthError('invalid_client', 'This app is not registered with Dejoiy Mail. Add the connector again.')
        uri = get('redirect_uri')
        if not redirect_ok(client['redirect_uris'], uri): raise OAuthError('invalid_request', 'The return address is not registered for this app.')
        state = get('state')
        back = lambda e, d: OAuthError(e, d, redirect=with_query(uri, {'error': e, 'error_description': d, **({'state': state} if state else {}), 'iss': self.origin}))
        if get('response_type') != 'code': raise back('unsupported_response_type', 'Only response_type=code is supported.')
        if get('code_challenge_method') != 'S256' or not re.fullmatch(r'[A-Za-z0-9_-]{43,128}', get('code_challenge')):
            raise back('invalid_request', 'PKCE with S256 is required.')
        if get('resource') and get('resource').rstrip('/') != self.resource: raise back('invalid_target', 'Unknown resource.')
        wanted = [s for s in get('scope').split() if s in SCOPES] or list(SCOPES)
        rid = secrets.token_urlsafe(24)
        with self.lock:
            now = self.clock()
            for k in [k for k, v in self.pending.items() if v['exp'] <= now]: self.pending.pop(k)
            if len(self.pending) > 2000: raise OAuthError('temporarily_unavailable', 'Try again in a few minutes.', 503)
            self.pending[rid] = {'client': get('client_id'), 'name': client['name'], 'redirect': uri, 'state': state,
                                 'challenge': get('code_challenge'), 'scopes': wanted, 'exp': now + PENDING_SECONDS}
        return rid

    def waiting(self, rid):
        with self.lock:
            p = self.pending.get(rid) if REQ.fullmatch(str(rid or '')) else None
            return dict(p) if p and p['exp'] > self.clock() else None

    def _finish(self, rid):
        with self.lock:
            p = self.pending.pop(rid, None) if REQ.fullmatch(str(rid or '')) else None
        if not p or p['exp'] <= self.clock(): raise OAuthError('invalid_request', 'This sign-in has expired. Start again from Claude.')
        return p

    def approve(self, rid, user, scopes):
        p = self._finish(rid)
        chosen = [s for s in p['scopes'] if s in scopes]
        if 'mail.read' not in chosen: chosen.insert(0, 'mail.read')   # every other permission builds on finding the mail
        code = secrets.token_urlsafe(32)
        with self.lock:
            now = self.clock()
            for k in [k for k, v in self.codes.items() if v['exp'] <= now]: self.codes.pop(k)
            self.codes[digest(code)] = {'client': p['client'], 'redirect': p['redirect'], 'challenge': p['challenge'],
                                        'scopes': chosen, 'user': user, 'exp': now + CODE_SECONDS}
        return with_query(p['redirect'], {'code': code, **({'state': p['state']} if p['state'] else {}), 'iss': self.origin})

    def deny(self, rid):
        p = self._finish(rid)
        return with_query(p['redirect'], {'error': 'access_denied', **({'state': p['state']} if p['state'] else {}), 'iss': self.origin})

    # ---- the token endpoint ----
    def token(self, form):
        get = lambda k: form.get(k, '') if isinstance(form.get(k, ''), str) else ''
        kind = get('grant_type')
        if get('resource') and get('resource').rstrip('/') != self.resource: raise OAuthError('invalid_target', 'Unknown resource.')
        if kind == 'authorization_code': return self._code(get)
        if kind == 'refresh_token': return self._refresh(get)
        raise OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')

    def _code(self, get):
        with self.lock: c = self.codes.pop(digest(get('code')), None)   # single use, even when the rest is wrong
        if not c or c['exp'] <= self.clock(): raise OAuthError('invalid_grant', 'The code is wrong or has expired.')
        if c['client'] != get('client_id') or c['redirect'] != get('redirect_uri'): raise OAuthError('invalid_grant', 'The code was issued to another app.')
        verifier = get('code_verifier')
        made = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        if not re.fullmatch(r'[A-Za-z0-9._~-]{43,128}', verifier) or not hmac.compare_digest(made, c['challenge']):
            raise OAuthError('invalid_grant', 'PKCE check failed.')
        now = int(self.clock()); gid = secrets.token_hex(8)
        with self.lock:
            client = self.data['clients'].get(c['client'])
            if not client: raise OAuthError('invalid_grant', 'This app is no longer registered.')
            client['used'] = now
            u = c['user']
            self.data['grants'][gid] = {'client': c['client'], 'app': client['name'], 'email': u['email'].lower(), 'name': u.get('name', ''),
                                        'admin': bool(u.get('isAdmin')), 'scopes': c['scopes'], 'created': now,
                                        'expires': now + GRANT_SECONDS, 'access': [], 'refresh': None}
            return self._issue(gid)

    def _refresh(self, get):
        m = TOKEN.fullmatch(get('refresh_token'))
        now = self.clock()
        with self.lock:
            g = self.data['grants'].get(m.group(2)) if m and m.group(1) == 'dmr' else None
            r = g and g.get('refresh')
            if not g or not r or not hmac.compare_digest(r['hash'], digest(m.group(0))) or r['exp'] <= now or g['expires'] <= now:
                raise OAuthError('invalid_grant', 'Sign in to Dejoiy Mail again.')
            if g['client'] != get('client_id'): raise OAuthError('invalid_grant', 'The token was issued to another app.')
            return self._issue(m.group(2))   # rotates: the old refresh token stops working now

    def _issue(self, gid):
        """New access and refresh tokens for a grant (caller holds the lock)."""
        g = self.data['grants'][gid]; now = int(self.clock())
        access = 'dmo_' + gid + '_' + secrets.token_urlsafe(32)
        refresh = 'dmr_' + gid + '_' + secrets.token_urlsafe(32)
        life = max(60, min(ACCESS_SECONDS, g['expires'] - now))
        g['access'] = [a for a in g['access'] if a['exp'] > now][-1:] + [{'hash': digest(access), 'exp': now + life}]
        g['refresh'] = {'hash': digest(refresh), 'exp': min(now + REFRESH_SECONDS, g['expires'])}
        for k in [k for k, v in self.data['grants'].items() if v['expires'] <= now]: self.data['grants'].pop(k)
        self.save()
        return {'access_token': access, 'token_type': 'Bearer', 'expires_in': life, 'refresh_token': refresh, 'scope': ' '.join(g['scopes'])}

    # ---- calls ----
    def check(self, raw):
        """The grant behind a live access token, or None (same answer for every kind of wrong)."""
        m = TOKEN.fullmatch(str(raw or '').strip())
        if not m or m.group(1) != 'dmo': return None
        now, want = self.clock(), digest(m.group(0))
        with self.lock:
            g = self.data['grants'].get(m.group(2))
            if not g or g['expires'] <= now: return None
            if not any(hmac.compare_digest(a['hash'], want) and a['exp'] > now for a in g['access']): return None
            return {'id': m.group(2), **{k: g[k] for k in ('email', 'name', 'admin', 'scopes', 'app')}}

    def revoke(self, raw):
        """RFC 7009: either token ends the whole grant. Unknown tokens are not an error."""
        m = TOKEN.fullmatch(str(raw or '').strip())
        if not m: return
        with self.lock:
            g = self.data['grants'].get(m.group(2))
            if not g: return
            held = [a['hash'] for a in g['access']] + ([g['refresh']['hash']] if g.get('refresh') else [])
            if any(hmac.compare_digest(h, digest(m.group(0))) for h in held):
                self.data['grants'].pop(m.group(2)); self.save()

    def grants_of(self, email):
        """The apps connected to a mailbox (never a token hash)."""
        email, now = email.lower(), self.clock()
        with self.lock:
            return [{'id': gid, 'app': g['app'], 'scopes': g['scopes'], 'created': g['created'], 'expires': g['expires']}
                    for gid, g in self.data['grants'].items() if g['email'] == email and g['expires'] > now]

    def disconnect(self, email, gid):
        with self.lock:
            g = self.data['grants'].get(str(gid))
            if not g or g['email'] != email.lower(): return False
            self.data['grants'].pop(str(gid)); self.save(); return True
