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

| Path                   | What it is                                               |
| ---------------------- | -------------------------------------------------------- |
| `darkwrite.db`         | Notes, workspaces, chats and file links                  |
| `notes/`               | Each note's content as JSON, readable without the server |
| `ydocs/`               | Each note's live editing state                           |
| `embeds/`              | Images and other files placed in notes                   |
| `video-streams/`       | Streaming copies of videos, rebuilt when missing         |
| `chat-agents.json`     | The chat agents the server can launch                    |
| `media-providers.json` | API keys of image and video providers, default models    |
| `chat-workspaces/`     | Default working folders for chats                        |
| `instance.json`        | Changes when a backup is restored                        |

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

Files pasted or attached to a message are saved in `attachments/` inside
the chat's folder, and the agent is told their paths, so its tools can open
and edit them. Nothing there is overwritten: a second `image.png` becomes
`image-2.png`.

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
Images and videos in notes appear as `![](embed://<id>)` and
`![video](embed://<id>)`.

## Image and video generation

Add provider API keys and default models in **Settings → Media
generation**. The keys stay in `media-providers.json` (readable only by the
server's user) and never go back to the apps. Backups leave them out.

The MCP server above then also offers `list_media_models`,
`get_model_schema`, `generate_image`, `generate_video` and
`get_media_job`. A model is a provider and a model id as that provider
names it, such as `replicate` with `openai/gpt-image-2.5-flare`. The
settings list suggestions, and any model id the provider takes works.
Results are stored as embeds, and added to a note when the agent passes
`noteId`.

Agents pass a quality with every image and video, such as `low` or
`high` (OpenAI, Replicate and fal take one), or `auto` to leave it to the
model. The default qualities in the settings are written into the tool
descriptions, so agents know them before they call; the server does not
fill them in. Agents read the descriptions when a chat starts, so a
changed default applies to new chats.

Other settings go in `providerOptions`. `get_model_schema` fetches the
settings a Replicate or fal model takes, with their allowed values and
defaults. Replicate needs its API token for this; other providers publish
no schema.

References come from an embed id, an `http(s)` URL, or a file in a chat's
folder:

- Images: input images to edit or follow, and a mask where the model takes
  one.
- Videos: a `start_frame`, a `last_frame`, and reference images or videos.
  The AI SDK cannot combine a last frame with references.

`list_media_models` says which inputs each provider takes. A request with a
reference the provider cannot take fails before it is sent; inputs a single
model ignores come back as warnings. A video takes minutes: the tool returns
a job id after about 45 seconds, and `get_media_job` waits for the rest.

## Video playback

The server turns each video in a note into an HLS stream with up to four
qualities (360p to 1080p, never above the source), timeline preview
thumbnails and a poster. Players pick the quality that fits the
connection, and the settings menu can fix one. This needs `ffmpeg` and
`ffprobe`; the Docker image has them. Without them, videos play from the
original file.

A video streams once it is processed, which takes about as long as the
video. Until then it plays from the original file. Streams live in
`video-streams/`; backups leave them out, and the server rebuilds a
missing one when the video is next opened.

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
