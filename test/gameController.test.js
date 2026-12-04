const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

const controllerPath = path.resolve(__dirname, "../controllers/gameController.js");
const calls = [];
const mockGame = {
  findById: (...args) => calls.push(["findById", ...args]),
  findByIdAndUpdate: (...args) => calls.push(["findByIdAndUpdate", ...args]),
  findByIdAndDelete: (...args) => calls.push(["findByIdAndDelete", ...args]),
};

const originalLoad = Module._load;
Module._load = function loadWithGameMock(request, parent, isMain) {
  if (parent?.filename === controllerPath && request === "../models/Game") {
    return mockGame;
  }
  return originalLoad.call(this, request, parent, isMain);
};
const controller = require(controllerPath);
Module._load = originalLoad;

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("game ID handlers reject malformed IDs before querying MongoDB", async (t) => {
  const handlers = [
    ["getGameById", controller.getGameById],
    ["updateGame", controller.updateGame],
    ["deleteGame", controller.deleteGame],
  ];

  for (const [name, handler] of handlers) {
    await t.test(name, async () => {
      calls.length = 0;
      const res = responseRecorder();

      await handler({ params: { id: "not-an-object-id" }, body: {} }, res);

      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, { success: false, message: "Invalid game id" });
      assert.deepEqual(calls, []);
    });
  }
});
