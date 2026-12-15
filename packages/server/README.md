# Darkwrite server

Stores every note, workspace, embed and chat, and serves them to each
connected Darkwrite app: the desktop app, or a browser tab on the web app
this server hosts. Apps keep only their own settings; the desktop app no
longer opens a database of its own.

Every app sees changes from the others as they happen. Two people in the
same note edit it together, with each other's carets and avatars shown.

## Run it with Docker

From the repository root:

```bash
echo "DARKWRITE_TOKEN=$(openssl rand -hex 32)" > .env
docker compose up -d
```

Open `http://<host>:8787` in a browser, or start the desktop app and enter
the same address. Both ask for the token, a display name and a colour.

The image builds the web app, so rebuild it after frontend changes:
`docker compose up -d --build`.

## Settings

| Variable                   | Default                         | Meaning                                          |
| -------------------------- | ------------------------------- | ------------------------------------------------ |
| `DARKWRITE_TOKEN`          | required, 16+ characters        | Access token every app must send                 |
| `PORT`                     | `8787`                          | Port to listen on                                |
| `HOST`                     | `0.0.0.0`                       | Address to listen on                             |
| `DARKWRITE_DATA_DIR`       | `./data` (`/data` in the image) | Database, notes, embeds, chats (see below)       |
| `DARKWRITE_WEB_DIR`        | none (`/app/web` in the image)  | Built web app to serve at `/`                    |
| `DARKWRITE_MIGRATIONS_DIR` | `packages/app-desktop/drizzle`  | SQL migrations                                   |
| `DARKWRITE_LOG_LEVEL`      | `info`                          | `debug`, `info`, `warn` or `error`               |

The data folder holds:

| Path                | What it is                                               |
| ------------------- | -------------------------------------------------------- |
| `darkwrite.db`      | Notes, workspaces, chats and file links                  |
| `notes/`            | Each note's content as JSON, readable without the server |
| `ydocs/`            | Each note's live editing state                           |
| `embeds/`           | Images and other files placed in notes                   |
| `chat-agents.json`  | The chat agents the server can launch                    |
| `chat-workspaces/`  | Default working folders for chats                        |
| `instance.json`     | Changes when a backup is restored                        |

## HTTPS

The token is the only lock. Put the server behind HTTPS before you expose
it beyond your own network. The proxy must pass WebSocket upgrades on
`/api/collab` (live editing) and must not buffer `/api/events` (live
updates, server-sent events). Caddy does both on its own:

```caddyfile
notes.example.com {
  reverse_proxy darkwrite:8787
}
```

With nginx, add `proxy_http_version 1.1` and the `Upgrade` and
`Connection` headers; the server already turns off nginx's buffering for
the event stream. Then connect to
`https://notes.example.com`; the apps switch to `wss://` for live editing.

## Chats

Chat agents run on the server, in the folder each chat is set to, as the
`node` user. The image ships OpenCode (`opencode`) and the Claude agent
(`claude-agent-acp`). Each needs to be signed in: mount your credentials
(see the commented lines in `docker-compose.yml`), or set API keys in a
profile's `env` in `chat-agents.json` in the data folder. Edit that file
to add other ACP agents; the default Claude profile runs it through `npx`,
so change its command to `claude-agent-acp` to use the installed copy.

Agents that support MCP over HTTP get the notes tools below on their own.

## Notes for outside agents (MCP)

`/api/mcp` is an MCP server (Streamable HTTP) that lets any agent read and
edit the notes. Send the token as a bearer token:

```json
{
  "mcpServers": {
    "darkwrite-notes": {
      "type": "http",
      "url": "https://notes.example.com/api/mcp",
      "headers": { "Authorization": "Bearer <DARKWRITE_TOKEN>" }
    }
  }
}
```

Tools: `list_workspaces`, `list_notes`, `search_notes`, `read_note`,
`create_note`, `update_note`, `append_to_note`, `move_note` and
`archive_note`. Notes are read and written as Markdown. Edits show up live
in open editors. Agents can move a note to Archived but cannot delete it.

## File links

A file link records a path on the device that created it. Every app sees
the link, but the file opens only on a desktop app where that path exists.

## Backup and restore

**Settings → Workspace → Backup** downloads a zip of everything on the
server. **Restore** uploads one and replaces everything, for everyone:
the server unpacks it, exits, and swaps the data in when it starts again.
The old data moves to a `before-restore-<time>` folder. The server
restarts only under Docker (`restart: unless-stopped`) or another
supervisor; open apps reload once it is back.

## Bring your existing notes

The data folder has the same layout as the desktop app's `darkwrite-data`
folder (`darkwrite.db`, `notes/`, `embeds/`). Restore a desktop backup zip
from Settings, or stop the server, copy those three into the volume, and
start it again; migrations run on start.

```bash
docker compose stop
docker run --rm -v darkwrite_darkwrite-data:/data -v ~/.config/Darkwrite/darkwrite-data:/old alpine \
  sh -c 'cp -r /old/darkwrite.db /old/notes /old/embeds /data/ && chown -R 1000:1000 /data'
docker compose start
```

## Develop

```bash
pnpm --filter @darkwrite/server build
DARKWRITE_TOKEN=dev-token-0123456789 node packages/server/dist/server.js
```

Don't run `pnpm deploy --prod` in your checkout: it switches the whole
workspace install to production-only and drops dev tools such as husky.
The Dockerfile runs it in a throwaway build stage.
