// Run with the Firestore emulator and built Functions (no live project access).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const projectId = "demo-tweettweetgolf-invitational";
const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || "", /^(localhost|127\.0\.0\.1):\d+$/);
const adminRequire = createRequire(
  path.resolve(__dirname, "../../functions/package.json"),
);
const uiRequire = createRequire(
  path.resolve(__dirname, "../../tweettweetgolf-ui/package.json"),
);
const admin = adminRequire("firebase-admin");
const client = uiRequire("firebase/firestore");
const apps = uiRequire("firebase/app");
test("28-player field, private draw, two different daily groups, offline scoring and awards", async () => {
  admin.initializeApp({ projectId });
  const db = admin.firestore();
  const { manageInvitational } = await import(
    pathToFileURL(adminRequire.resolve("./lib/invitational/manage.js"))
  );
  const members = Array.from({ length: 28 }, (_, i) => ({
    id: "p" + i,
    index: i === 14 ? 13 : i - 1,
  }));
  members[13].index = 13;
  const course = {
    name: "Test links",
    tees: "White",
    rating: 72,
    slope: 113,
    par: 72,
    holes: Array.from({ length: 18 }, (_, i) => ({
      number: i + 1,
      par: i === 0 ? 3 : i === 1 ? 5 : 4,
      hcpIndex: i + 1,
    })),
  };
  const batch = db.batch();
  for (const { id } of members)
    batch.set(db.doc("players/" + id), {
      displayName: id,
      authUid: "uid-" + id,
      isAdmin: id === "p0",
    });
  batch.set(db.doc("courses/test"), course);
  await batch.commit();
  const eventId = "rehearsal";
  let revision = 0;
  const invoke = (fields, uid = "uid-p0") =>
    manageInvitational.run({
      data: { eventId, revision, ...fields },
      auth: { uid, token: {} },
    });
  async function save(fields) {
    revision = (await invoke(fields)).revision;
  }
  const start = new Date(Date.now() + 12 * 3600000).toISOString();
  await save({
    action: "roster",
    name: "Rehearsal",
    start,
    roster: members,
    freeze: true,
  });
  const pairs = members
    .slice(0, 14)
    .map(({ id }, i) => ({ a: id, b: members[i + 14].id }));
  const ref = db.doc("invitationals/" + eventId);
  await save({ action: "draft", pairs });
  assert.equal((await ref.get()).get("pairs").length, 0);
  await assert.rejects(invoke({ action: "readDraft" }, "uid-p3"));
  await assert.rejects(
    invoke({
      action: "publish",
      pairs: pairs.map((p) => ({ ...p, b: "p14" })),
    }),
  );
  await assert.rejects(
    invoke({ action: "publish", pairs: pairs.map((p) => ({ ...p, b: p.a })) }),
  );
  await save({ action: "publish", pairs });
  const groups = Array.from({ length: 7 }, (_, i) => ({
    pairs: [pairs[i * 2].a, pairs[i * 2 + 1].a],
    time: "",
  }));
  await save({ action: "schedule", day: "1", courseId: "test", groups });
  await save({
    action: "schedule",
    day: "2",
    courseId: "test",
    groups: groups.map((g, i) => ({
      ...g,
      pairs: [g.pairs[0], groups[(i + 1) % 7].pairs[1]],
    })),
  });
  function device(id) {
    const app = apps.initializeApp(
      { projectId, apiKey: "demo", appId: id },
      id,
    );
    const store = client.getFirestore(app);
    client.connectFirestoreEmulator(
      store,
      "127.0.0.1",
      Number(host.split(":")[1]),
      { mockUserToken: { sub: "uid-" + id } },
    );
    return store;
  }
  const scorer = device("p14"),
    partner = device("p1"),
    outsider = device("p2");
  const card = (store, key = "1_0_1") =>
    client.doc(store, ref.path + "/cards/" + key);
  try {
    await assert.rejects(
      client.getDoc(client.doc(outsider, ref.path + "/private/draw")),
      /permission/i,
    );
    await assert.rejects(
      client.updateDoc(card(outsider), { "gross.p0": 5 }),
      /permission/i,
    );
    await client.disableNetwork(scorer);
    const queued = client.updateDoc(card(scorer), {
      "gross.p1": 3,
      "pins.p14": 17,
    });
    await client.updateDoc(card(partner), { "gross.p0": 5, "pins.p1": 17 });
    await client.enableNetwork(scorer);
    await queued;
    const snapshot = await client.getDocFromServer(card(scorer));
    assert.deepEqual(snapshot.get("gross"), { p0: 5, p1: 3 });
    await assert.rejects(
      client.updateDoc(card(scorer, "1_0_2"), { "pins.p14": 0 }),
      /permission/i,
    );
    await assert.rejects(
      client.updateDoc(card(scorer), { "gross.p27": 4 }),
      /permission/i,
    );
    await assert.rejects(
      client.updateDoc(card(scorer), { "gross.p0": 0 }),
      /permission/i,
    );
    await assert.rejects(
      invoke({ action: "schedule", day: "1", courseId: "test", groups }),
    );
    const fill = db.batch();
    for (const d of (await ref.collection("cards").get()).docs)
      fill.update(d.ref, {
        gross: Object.fromEntries(d.get("players").map((id) => [id, 4])),
      });
    await fill.commit();
    await save({ action: "lock", day: "1", locked: true });
    await assert.rejects(
      client.updateDoc(card(partner), { "gross.p0": 6 }),
      /permission/i,
    );
    await save({
      action: "award",
      category: "pin-1-1",
      winners: ["p14", "p1"],
    });
    await save({ action: "award", category: "team1", winners: ["p0"] });
    await assert.rejects(
      invoke({ action: "award", category: "net", winners: ["p0"] }),
    );
    await save({ action: "lock", day: "2", locked: true });
    for (const category of ["gross", "net", "team2"])
      await save({ action: "award", category, winners: ["p0"] });
    assert.equal(Object.keys((await ref.get()).get("awards")).length, 5);
    await save({ action: "lock", day: "1", locked: false });
    assert.deepEqual((await ref.get()).get("awards"), { team2: ["p0"] });
  } finally {
    await Promise.all(
      [scorer, partner, outsider].map((s) => client.terminate(s)),
    );
    await admin.app().delete();
  }
});
