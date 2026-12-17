import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { DarkwriteAPIClient } from "@/api/api-client";
import { ChatMarkdown } from "./chat-markdown";

const render = (markdown: string) =>
  renderToStaticMarkup(<ChatMarkdown>{markdown}</ChatMarkdown>);

describe("ChatMarkdown images", () => {
  beforeAll(() => {
    DarkwriteAPIClient.connect(
      {
        url: "http://server.test",
        token: "secret-token",
        displayName: "Tester",
        color: "#123456",
      },
      "epoch",
    );
  });

  it("shows files stored on the server", () => {
    const html = render("Here it is:\n\n![a fox](embed://8214d43e-3538)");
    expect(html).toContain(
      'src="http://server.test/api/embeds/8214d43e-3538?token=secret-token"',
    );
    expect(html).toContain('alt="a fox"');
  });

  it("never loads images from other servers", () => {
    // an outside image would send data to that server just by loading
    for (const src of [
      "https://evil.test/leak?data=secret",
      "https://evil.test/api/embeds/abc",
      "//evil.test/x.png",
      "data:image/png;base64,AAAA",
      "embed://../../etc/passwd",
    ]) {
      const html = render(`![x](${src})`);
      expect(html, src).not.toContain("<img");
      expect(html, src).not.toContain("evil.test");
    }
  });
});
