// Tries the app here without a Leafen:  node tests/serve.mjs [port]
// The screen runs in a sealed frame, with the SDK's own ui/leafen.js in it; the
// page around it (tests/page.html) answers as Leafen's would, and the built
// worker runs behind it with its data in memory. Two windows with other people,
// or one opened by an invite link, meet in the app's rooms. ?language=ko&person=min
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, normalize } from "node:path";
import { openHost } from "./host.mjs";

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".mp3": "audio/mpeg" };
export async function serve(port = 8017, options = { people: { dana: "Dana", min: "민서", jo: "Jo", ada: "Ada" } }) {
  const host = await openHost(options);
  const server = createServer(async (asked, answer) => {
    const { pathname } = new URL(asked.url, "http://here");
    if (pathname === "/run") {
      let text = "";
      for await (const piece of asked) text += piece;
      const { action, input, person } = JSON.parse(text);
      answer.setHeader("content-type", "application/json");
      return answer.end(JSON.stringify(await host.run(action, input, person).catch((error) => ({ ok: false, error: "app_failed", message: error.message }))));
    }
    const name = pathname === "/" ? "tests/page.html" : normalize(pathname).slice(1);
    try {
      if (name !== "tests/page.html" && !name.startsWith("ui/")) throw new Error();
      const file = readFileSync(new URL(`../${name}`, import.meta.url));
      answer.setHeader("content-type", types[extname(name)] ?? "application/octet-stream");
      if (name.startsWith("ui/")) {
        answer.setHeader("access-control-allow-origin", "*");
        answer.setHeader("content-security-policy", "sandbox allow-scripts; default-src 'none'; script-src http: 'unsafe-inline'; style-src http: 'unsafe-inline'; img-src http: data: blob:; media-src http: blob:; font-src http:; connect-src ws:");
      }
      answer.end(file);
    } catch { answer.statusCode = 404; answer.end(); }
  });
  server.on("upgrade", (asked, socket) => {
    const from = new URL(asked.url, "http://here").searchParams;
    const key = createHash("sha1").update(asked.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
    const send = (bytes, kind = 2) => {
      const head = bytes.length < 126 ? [bytes.length] : bytes.length < 65536 ? [126, bytes.length >> 8, bytes.length & 255] : [127, 0, 0, 0, 0, ...[24, 16, 8, 0].map((by) => (bytes.length >>> by) & 255)];
      if (!socket.destroyed) socket.write(Buffer.concat([Buffer.from([128 | kind, ...head]), Buffer.from(bytes)]));
    };
    const length = (value) => { const bytes = []; while (value > 127) { bytes.push((value & 127) | 128); value >>>= 7; } return [...bytes, value]; };
    const here = host.enter(from.get("room"), from.get("guest") ? { guest: from.get("guest") } : { person: from.get("person") },
      (text) => { const bytes = Buffer.from(text); send(Buffer.from([5, ...length(bytes.length), ...bytes])); });
    const heard = (bytes) => {
      if (bytes[0] === 9) return send([10]);
      if (bytes[0] !== 5) return;
      let at = 1;
      while (bytes[at] > 127) at++;
      here.say(bytes.subarray(at + 1).toString()).catch((error) => console.error(error));
    };
    let waiting = Buffer.alloc(0);
    socket.on("data", (more) => {
      waiting = Buffer.concat([waiting, more]);
      while (waiting.length >= 6) {
        const short = waiting[1] & 127, at = short === 126 ? 4 : 2, size = short === 126 ? waiting.readUInt16BE(2) : short;
        if (waiting.length < at + 4 + size) return;
        const mask = waiting.subarray(at, at + 4), bytes = Buffer.from(waiting.subarray(at + 4, at + 4 + size)).map((byte, index) => byte ^ mask[index % 4]);
        const kind = waiting[0] & 15;
        waiting = waiting.subarray(at + 4 + size);
        if (kind === 8) { send(bytes, 8); socket.end(); } else if (kind === 9) send(bytes, 10); else if (kind === 2) heard(Buffer.from(bytes));
      }
    });
    socket.on("error", () => socket.destroy());
    socket.on("close", here.leave);
    server.on("cut", () => socket.destroy());
  });
  await new Promise((done) => server.listen(port, done));
  return { ...host, server, cut: () => server.emit("cut"), address: `http://localhost:${server.address().port}/` };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log((await serve(Number(process.argv[2]) || 8017)).address);
