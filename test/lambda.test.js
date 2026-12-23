const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Module = require("node:module");
const { test } = require("node:test");

// Run each real source module with explicit dependency substitutes so tests
// cannot contact YouTube, Slack, or AWS.
function loadModule(filename, dependencies) {
    const absolute = path.join(__dirname, "..", filename);
    const source = fs.readFileSync(absolute, "utf8");
    const module = { exports: {} };
    const wrapper = vm.runInThisContext(Module.wrap(source), { filename: absolute });
    wrapper.call(module.exports, module.exports, id => {
        if (!Object.prototype.hasOwnProperty.call(dependencies, id)) {
            throw new Error("Unexpected dependency: " + id);
        }
        return dependencies[id];
    }, module, absolute, path.dirname(absolute));
    return module.exports;
}

const game = { title: "MLB Mets Game Highlights", id: "id1", url: "https://example.com/game" };
const response = { statusCode: 200, body: JSON.stringify(game), isBase64Encoded: false };
const event = { headers: { MLBAPIRequest: "test-secret" }, body: JSON.stringify({ params: { team: "Mets" } }) };

test("condensed game handler returns the existing API response shape", async () => {
    process.env.MLBAPIRequest = "test-secret";
    let searchedTeam;
    const { handler } = loadModule("lambdaCondensedGame.js", {
        "./mlb-api": { findCondensedGameFromYouTube: async team => { searchedTeam = team; return game; } }
    });
    assert.equal(handler.length, 1);
    assert.deepEqual(await handler(event), response);
    assert.equal(searchedTeam, "mets");
});

test("condensed game handler returns an empty object for no match", async () => {
    process.env.MLBAPIRequest = "test-secret";
    const { handler } = loadModule("lambdaCondensedGame.js", {
        "./mlb-api": { findCondensedGameFromYouTube: async () => null }
    });
    assert.deepEqual(await handler(event), { ...response, body: "{}" });
});

test("condensed game handler rejects invalid inputs before external calls", async () => {
    process.env.MLBAPIRequest = "test-secret";
    const { handler } = loadModule("lambdaCondensedGame.js", {
        "./mlb-api": { findCondensedGameFromYouTube: async () => assert.fail("Unexpected external call") }
    });
    await assert.rejects(handler({ ...event, headers: {} }), /400 Invalid Input/);
    await assert.rejects(handler({ ...event, headers: { MLBAPIRequest: "wrong" } }), /400 Invalid Input/);
    await assert.rejects(handler({ ...event, body: "{}" }), /400 Invalid Input/);
    await assert.rejects(handler({ ...event, body: "invalid" }), /400 Invalid Input/);
});

test("condensed game handler propagates a feed failure as a Lambda error", async () => {
    process.env.MLBAPIRequest = "test-secret";
    const { handler } = loadModule("lambdaCondensedGame.js", {
        "./mlb-api": { findCondensedGameFromYouTube: async () => { throw new Error("feed unavailable"); } }
    });
    await assert.rejects(handler(event), /500 Internal Error/);
});

test("feed lookup parses XML and matches the team while preserving result fields", async () => {
    const xml = '<feed><entry><title>MLB Mets Game Highlights</title><link href="https://example.com/game"/><id>id1</id></entry></feed>';
    const api = loadModule("mlb-api.js", {
        request: (options, callback) => {
            assert.equal(options.timeout, 5000);
            callback(null, { statusCode: 200 }, xml);
        },
        xml2js: require("xml2js")
    });
    assert.deepEqual(await api.findCondensedGameFromYouTube("mets"), game);
    assert.equal(await api.findCondensedGameFromYouTube("other"), null);
});

test("feed lookup rejects request or parse errors rather than leaving Lambda pending", async () => {
    const first = loadModule("mlb-api.js", {
        request: (options, callback) => callback(new Error("unavailable")),
        xml2js: require("xml2js")
    });
    await assert.rejects(first.findCondensedGameFromYouTube("mets"), /unavailable/);
    const second = loadModule("mlb-api.js", {
        request: (options, callback) => callback(null, {}, "not XML"),
        xml2js: require("xml2js")
    });
    await assert.rejects(second.findCondensedGameFromYouTube("mets"));
});

function monitor({ lastId, lookup = async () => game, send = async () => {}, save = async () => {} }) {
    process.env.TEAM = "Mets";
    const implementation = loadModule("mlb-monitor.js", {
        "@slack/client": { IncomingWebhook: class { send(message) { return send(message); } } },
        "aws-sdk": {
            config: { update() {} },
            S3: class {
                getObject() { return { promise: async () => ({ Body: Buffer.from(JSON.stringify({ id: lastId })) }) }; }
                putObject(params) { return { promise: () => save(params) }; }
            }
        },
        "./mlb-api": { findCondensedGameFromYouTube: lookup }
    });
    return loadModule("lambdaMonitor.js", { "./mlb-monitor": implementation }).handler;
}

test("monitor skips unchanged games and performs no external writes", async () => {
    const handler = monitor({
        lastId: game.id,
        send: async () => assert.fail("Unexpected message"),
        save: async () => assert.fail("Unexpected save")
    });
    assert.equal(await handler({}), "No updates");
});

test("monitor waits for notification and persistence before resolving", async () => {
    let finishSend;
    let startedSend;
    const sendStarted = new Promise(resolve => { startedSend = resolve; });
    let finishSave;
    let startedSave;
    const saveStarted = new Promise(resolve => { startedSave = resolve; });
    let saved = false;
    let finished = false;
    const handler = monitor({
        lastId: "old",
        send: message => {
            assert.equal(message, game.title + "\n" + game.url);
            startedSend();
            return new Promise(resolve => { finishSend = resolve; });
        },
        save: params => {
            assert.deepEqual(JSON.parse(params.Body), game);
            saved = true;
            startedSave();
            return new Promise(resolve => { finishSave = resolve; });
        }
    });
    assert.equal(handler.length, 1);
    const result = handler({}).then(value => { finished = true; return value; });
    await sendStarted;
    assert.equal(saved, false);
    assert.equal(finished, false);
    finishSend();
    await saveStarted;
    assert.equal(finished, false);
    finishSave();
    assert.equal(await result, "Updated");
});

test("monitor preserves save failure status and feed failure error", async () => {
    const saveFailure = monitor({ lastId: "old", save: async () => { throw new Error("write failed"); } });
    assert.equal(await saveFailure({}), "Updated but not saved");
    const feedFailure = monitor({ lookup: async () => { throw new Error("feed failed"); } });
    await assert.rejects(feedFailure({}), /Error finding condensed game/);
});
