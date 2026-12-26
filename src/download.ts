// GitHub release asset pinned by the size and digest in this plugin version.
export const EXAMPLE_BYTES = 29_932_772;

interface RangeResponse {
    status: number;
    headers: Record<string, string>;
    arrayBuffer: ArrayBuffer;
}
type ReadRange = (start: number, end: number) => Promise<RangeResponse>;

// Obsidian's cross-platform network API only exposes completed response bodies.
// Use byte ranges to measure received bytes even across GitHub's cross-origin redirect.
export async function downloadRanges(
    total: number,
    read: ReadRange,
    report: (received: number) => void,
    signal: AbortSignal,
): Promise<ArrayBuffer> {
    const output = new Uint8Array(total);
    const partSize = 1024 * 1024;
    let received = 0;
    async function part(start: number) {
        signal.throwIfAborted();
        const end = Math.min(start + partSize, total) - 1;
        const response = await read(start, end);
        signal.throwIfAborted();
        const bytes = new Uint8Array(response.arrayBuffer);
        if (response.status === 200 && start === 0 && bytes.length === total) {
            report(total);
            return response.arrayBuffer;
        }
        const range = response.headers["content-range"] ?? response.headers["Content-Range"];
        if (
            response.status !== 206 ||
            range !== `bytes ${start}-${end}/${total}` ||
            bytes.length !== end - start + 1
        ) {
            throw Error("Invalid download range / 下载数据范围不一致");
        }
        output.set(bytes, start);
        received += bytes.length;
        report(received);
    }
    const full = await part(0);
    if (full) return full;
    for (let start = partSize; start < total; start += 3 * partSize) {
        const batch = [];
        for (let offset = start; offset < Math.min(start + 3 * partSize, total); offset += partSize) {
            batch.push(part(offset));
        }
        await Promise.all(batch);
    }
    return output.buffer;
}
