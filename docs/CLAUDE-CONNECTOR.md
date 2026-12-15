# Claude connector for Dejoiy Mail

Lets Claude read, search and draft mail in a Dejoiy Mail mailbox, and send a draft when you ask it to.
Claude never sees the mailbox password: you sign in on Dejoiy Mail's own page and pick what Claude may do.

Connector address: `https://mail.dejoiy.com/mcp`

## What Claude can do

| Tool | Needs | What it does |
| --- | --- | --- |
| `search_mail` | Read (always on) | Lists mail in a folder, with Zimbra search words (`from:`, `subject:`, `after:`) |
| `read_mail` | Read | Opens one mail: sender, recipients, text, attachment names |
| `save_draft` | Write drafts | Saves a new draft, a reply, or a change to a draft. Never sends |
| `send_draft` | Send | Sends a draft from Drafts. Same rules as the Send button: admin's outside-mail block, relay, Sent copy, activity log |

## Deploy (on the Contabo server, as root)

1. Merge the pull request into `fix/dejoiy-mail-completion`.
2. Run the usual update:

   ```
   bash /opt/mail-dejoiy/deploy/update.sh
   ```

3. Check the sign-in address answers:

   ```
   curl -s https://mail.dejoiy.com/.well-known/oauth-protected-resource
   curl -si https://mail.dejoiy.com/mcp -X POST -H 'Content-Type: application/json' -d '{}' | head -3
   ```

   The first prints JSON with `"resource": "https://mail.dejoiy.com/mcp"`. The second answers `401` with a `WWW-Authenticate` line.

No nginx change is needed: `deploy/nginx-dmail.conf` already sends every path to the app.
Connections are kept in `/var/lib/dmail/mcp-oauth.json` (only hashes of keys, file mode 600).

To switch the connector off, add `MCP_CONNECTOR=0` to `/etc/dmail/adapter.env` and run `systemctl restart dmail`.

## Connect it in Claude

1. In Claude, open Settings > Connectors and add a custom connector.
2. Name: `Dejoiy Mail`. URL: `https://mail.dejoiy.com/mcp`. Leave the OAuth fields empty.
3. Press Connect. Dejoiy Mail opens: sign in if asked, untick anything you don't want Claude to do, then Allow.

Claude Code works the same way: `claude mcp add --transport http dejoiy-mail https://mail.dejoiy.com/mcp`, then `/mcp` to sign in.

## See or remove connections

Open `https://mail.dejoiy.com/oauth/apps` while signed in. Disconnect stops Claude at once.
Each connection also ends by itself after 90 days; Claude then asks you to sign in again.

## Notes

- Only Claude's own return addresses (`https://claude.ai/api/mcp/auth_callback` and Claude Code on `localhost`) can connect.
- Sign-in uses OAuth 2.1 with PKCE. Keys last 1 hour and renew for up to 30 days of no use.
- Sends and connects show in the activity log as `send` (via Claude) and `mcp:connect` / `mcp:disconnect`.
- Replacing a draft with `save_draft` keeps its text and recipients, not its attachments.
