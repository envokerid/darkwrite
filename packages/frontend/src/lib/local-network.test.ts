import { describe, expect, it } from "vitest";
import { isLocalNetworkHost } from "./local-network";

describe("isLocalNetworkHost", () => {
  it("asks for addresses on the local network only", () => {
    const local = ["192.168.1.10", "10.0.2.2", "172.20.0.5", "nas", "pi.local"];
    const remote = ["notes.example.com", "8.8.8.8", "172.32.0.1", "localhost"];
    expect(local.filter(isLocalNetworkHost)).toEqual(local);
    expect(remote.filter(isLocalNetworkHost)).toEqual([]);
    expect(isLocalNetworkHost("[fd12::1]")).toBe(true);
  });
});
