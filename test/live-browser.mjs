// Synthetic popup. Intercept the loopback request without a private companion.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
export function liveFixture() {
  const proof = randomBytes(32).toString("base64url"),
    owner = randomBytes(32).toString("base64url");
  const origin = "http://127.0.0.1:51234";
  return {
    dropAfterCommit: ["liveClaim", "liveShare", "livePulse"],
    url: "https://room.invalid/#desktop=v2.51234." + proof + "." + owner,
    async review(host, guest, store) {
      const batches = [];
      await host.context().route(origin + "/live", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<script>
     const tell=(kind,more={})=>opener.postMessage({kind,proof:"${proof}",...more},"https://room.invalid");
     let route;
     window.onmessage=e=>{
       if(e.data.kind==="liveSetup")route=e.data.route;
       if(e.data.kind==="liveBatch" && (!route?.guest || JSON.stringify(route)!==JSON.stringify(e.data.route)))throw Error("Missing route");
       const {kind,owner,claim,lines}=e.data;
       if(kind==="liveSetup" && owner==="${owner}")tell("liveOffer",{automatic:true,chronicle:false,rehearsal:false});
       if(kind==="liveCheck")tell("liveReady");
       if(kind==="liveBatch"){
         console.log(JSON.stringify(lines));
         tell("liveAccepted",{claim});
         setTimeout(()=>tell("liveReply",{text:"Synthetic response",claim}),900);
       }
     };
     setInterval(()=>tell("liveHeartbeat"),3000);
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
      const session = (await store.read()).profiles[0].live.id;
      await host
        .getByText("Reconnecting to Addi…", { exact: true })
        .waitFor({ timeout: 28000 });
      await host.getByText("● Addi is live", { exact: true }).waitFor();
      assert.equal((await store.read()).profiles[0].live.id, session);
      assert.equal(popup.isClosed(), false);
      console.log("Lost heartbeat recovered under the same authorization.");
      await guest.fill("#text", "A new message");
      await guest.click("#send");
      await host.waitForSelector("#callLive");
      assert.equal(await guest.isVisible("#callLive"), false);
      assert.equal(batches.length, 0);
      await host.click("#callLive");
      await guest.getByText("Delivered to Addi", { exact: true }).waitFor();
      await guest.getByText("Synthetic response", { exact: true }).waitFor();
      assert.deepEqual(
        batches.map((lines) => lines.map((l) => l.words)),
        [["A new message"]],
      );
      assert.equal((await store.read()).lines.at(-1).attribution.live, true);
      await guest.getByText("Answered by Addi", { exact: true }).waitFor();
      await host.getByText("● Addi is live", { exact: true }).waitFor();
      await guest.click("#stopLive");
      await host.waitForSelector("#goLive");
      await host.getByText("Addi disconnected", { exact: true }).waitFor();
      assert.match(await host.innerText("#goLive"), /Reconnect/);
      assert(
        popup.isClosed() ||
          (await popup.waitForEvent("close").then(() => true)),
      );
    },
  };
}
