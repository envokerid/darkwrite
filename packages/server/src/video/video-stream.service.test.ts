import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { okAsync } from "neverthrow";
import { afterAll, describe, expect, it } from "vitest";
import type { EmbedRow } from "@/db/schema";
import { VideoStreamService } from "./video-stream.service";
import { withToken } from "./video-transcode";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const row: EmbedRow = {
  id: "clip-1",
  ownerId: null,
  fileType: "mp4",
  fileSize: 0,
  displayName: null,
  fileName: "clip-1",
  uploadedAt: new Date(),
  workspaceId: "ws",
};

describe.skipIf(!hasFfmpeg)("VideoStreamService", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dw-video-"));
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("makes a stream with qualities, previews and a poster", async () => {
    // a 3 second 720p clip with sound
    const source = join(dir, "source.mp4");
    execFileSync("ffmpeg", [
      ...["-loglevel", "error", "-y"],
      ...["-f", "lavfi", "-i", "testsrc2=duration=3:size=1280x720:rate=24"],
      ...["-f", "lavfi", "-i", "sine=duration=3"],
      ...["-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", source],
    ]);
    const buffer = await readFile(source);
    const streams = VideoStreamService({
      dir: join(dir, "streams"),
      embeds: {
        getEmbedById: () => okAsync(row),
        getEmbedFile: () => okAsync({ embed: row, buffer }),
      },
    });
    (await streams.cleanUp())._unsafeUnwrap();

    expect((await streams.status("clip-1"))._unsafeUnwrap()).toBe("processing");
    let status = "processing";
    for (let i = 0; i < 120 && status === "processing"; i++) {
      await new Promise((r) => setTimeout(r, 250));
      status = (await streams.status("clip-1"))._unsafeUnwrap();
    }
    expect(status).toBe("ready");

    const master = (await streams.file("clip-1", "master.m3u8"))
      ._unsafeUnwrap()
      .buffer.toString();
    // 360p, 540p and 720p; nothing above the source
    expect(master.match(/RESOLUTION=/g)).toHaveLength(3);
    expect(master).not.toContain("1920x1080");
    expect(withToken(master, "master.m3u8", "secret").split("\n")).toContain(
      "v0/index.m3u8?token=secret",
    );

    const vtt = (await streams.file("clip-1", "storyboard.vtt"))
      ._unsafeUnwrap()
      .buffer.toString();
    expect(vtt).toContain("storyboard.jpg#xywh=0,0,160,90");
    expect((await streams.file("clip-1", "poster.jpg")).isOk()).toBe(true);
    expect((await streams.file("clip-1", "../source.mp4")).isErr()).toBe(true);
  }, 60_000);
});
