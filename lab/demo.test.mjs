import test from "node:test";
import assert from "node:assert/strict";
import { bridge, growth, sample } from "./demo.mjs";

function leg(ext, id = "a", state = "Up") {
  const fields = Array(14).fill("");
  fields[0] = "PJSIP/" + ext + "-000001ab";
  fields[4] = state;
  fields[12] = id;
  return fields.join("!");
}
const pair = ["1001", "2001"];
const conversation = [leg("1001"), leg("2001")].join("\r\n");
test("both endpoints must be answered on one unambiguous bridge", () => {
  assert.equal(bridge(conversation, pair).id, "a");
  for (const other of [
    leg("2001", "b"),
    leg("2001", "a", "Ringing"),
    "",
    leg("2001") + "\n" + leg("2001"),
  ])
    assert.equal(bridge(leg("1001") + "\n" + other, pair), undefined);
});
test("transfer is only complete after the agent leaves", () => {
  const call = [leg("1002"), leg("2001")].join("\n");
  assert.ok(bridge(call, ["1002", "2001"], "2002"));
  assert.equal(
    bridge(call + "\n" + leg("2002"), ["1002", "2001"], "2002"),
    undefined,
  );
});
test("require bidirectional growth on each leg of the same call", () => {
  const call = bridge(conversation, pair);
  const snapshot = (rx, tx) => ({
    ...call,
    stats: sample(
      call.channels
        .map(
          (ch) =>
            "  " +
            ch +
            " 00:00:30 ulaw " +
            rx +
            " 0 0 0.012 " +
            tx +
            " 0 0 0.011 0.008",
        )
        .join("\n"),
      call.channels,
    ),
  });
  const before = snapshot(100, 125),
    after = snapshot(180, 210);
  assert.deepEqual(growth(before, after)[0], {
    extension: "1001",
    codec: "ulaw",
    received: 80,
    sent: 85,
  });
  assert.equal(growth(before, snapshot(110, 125)), undefined);
  assert.equal(growth(before, { ...after, id: "b" }), undefined);
  assert.equal(
    growth(before, { ...after, stats: sample("not valid", call.channels) }),
    undefined,
  );
  after.stats[1].rx = 0;
  assert.equal(growth(before, after), undefined);
});
