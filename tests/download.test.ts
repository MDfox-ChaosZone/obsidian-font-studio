import { describe, expect, it } from "vitest";
import { downloadRanges } from "../src/download";

const chunk = 1024 * 1024;
describe("sample download progress", () => {
    it("counts complete ranges once and assembles them in file order", async () => {
        const total = 2 * chunk + 7;
        const updates: number[] = [];
        const result = await downloadRanges(
            total,
            async (start, end) => {
                if (start === chunk) await new Promise((resolve) => setTimeout(resolve, 10));
                return {
                    status: 206,
                    headers: { "content-range": `bytes ${start}-${end}/${total}` },
                    arrayBuffer: new Uint8Array(end - start + 1).fill(start / chunk + 1).buffer,
                };
            },
            (n) => updates.push(n),
            new AbortController().signal,
        );
        expect(updates).toEqual([chunk, chunk + 7, total]);
        expect([0, chunk, 2 * chunk].map((i) => new Uint8Array(result)[i])).toEqual([1, 2, 3]);
    });
    it("accepts a complete response from a server that ignores the initial range", async () => {
        const bytes = new Uint8Array([5, 8]).buffer;
        const updates: number[] = [];
        expect(
            await downloadRanges(
                2,
                async () => ({ status: 200, headers: {}, arrayBuffer: bytes }),
                (n) => updates.push(n),
                new AbortController().signal,
            ),
        ).toEqual(bytes);
        expect(updates).toEqual([2]);
    });
    it("rejects unexpected ranges before counting their bytes", async () => {
        const updates: number[] = [];
        await expect(
            downloadRanges(
                2,
                async () => ({
                    status: 206,
                    headers: { "content-range": "bytes 1-1/2" },
                    arrayBuffer: new ArrayBuffer(1),
                }),
                (n) => updates.push(n),
                new AbortController().signal,
            ),
        ).rejects.toThrow();
        expect(updates).toEqual([]);
    });
});
