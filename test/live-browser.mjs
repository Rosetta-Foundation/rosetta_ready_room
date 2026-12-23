// Synthetic popup. Intercept the loopback request without a private companion.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
export function liveFixture() {
  const proof = randomBytes(32).toString("base64url"),
    owner = randomBytes(32).toString("base64url");
  const origin = "http://127.0.0.1:51234";
  return {
    url: "https://room.invalid/#desktop=51234." + proof + "." + owner,
    async review(host, guest, store) {
      const batches = [];
      await host.context().route(origin + "/live", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<script>
     const tell=(kind,more={})=>opener.postMessage({kind,proof:"${proof}",...more},"https://room.invalid");
     window.onmessage=e=>{
       const {kind,owner,claim,lines}=e.data;
       if(kind==="liveSetup" && owner==="${owner}")tell("liveOffer",{automatic:true,chronicle:false,rehearsal:false});
       if(kind==="liveCheck")tell("liveReady");
       if(kind==="liveBatch"){
         console.log(JSON.stringify(lines));
         tell("liveReply",{text:"Synthetic response",claim});
       }
     };
     tell("liveHello");
     </script>`,
        }),
      );
      await host.click("#propose");
      await guest.getByRole("button", { name: "Allow", exact: true }).click();
      const [popup] = await Promise.all([
        host.waitForEvent("popup"),
        host.click("#goLive"),
      ]);
      popup.on("console", (message) => {
        if (message.type() === "log") batches.push(JSON.parse(message.text()));
      });
      await guest.locator("#live .addi-avatar img").waitFor();
      await guest.click("#acceptLive");
      await guest.fill("#text", "A new message");
      await guest.click("#send");
      await host.waitForSelector("#callLive");
      assert.equal(await guest.isVisible("#callLive"), false);
      assert.equal(batches.length, 0);
      await host.click("#callLive");
      await guest.getByText("Synthetic response", { exact: true }).waitFor();
      assert.deepEqual(
        batches.map((lines) => lines.map((l) => l.words)),
        [["A new message"]],
      );
      assert.equal((await store.read()).lines.at(-1).attribution.live, true);
      await guest.click("#stopLive");
      await host.waitForSelector("#goLive");
      assert(
        popup.isClosed() ||
          (await popup.waitForEvent("close").then(() => true)),
      );
    },
  };
}
