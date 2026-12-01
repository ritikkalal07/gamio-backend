const test = require("node:test");
const assert = require("node:assert/strict");
const { gameKey, parseGameRow } = require("../utils/gameImport");

test("parses every supported game field and applies numeric values", () => {
  const result = parseGameRow({
    name: "  Box Cricket  ",
    photo: " https://example.test/venue.jpg ",
    description: " Indoor court ",
    place: " Ahmedabad ",
    price: "500",
    players: "12",
    openingHour: "9",
    closingHour: "22",
    slotDuration: "60",
  });

  assert.deepEqual(result, {
    game: {
      name: "Box Cricket",
      photo: "https://example.test/venue.jpg",
      description: "Indoor court",
      place: "Ahmedabad",
      price: 500,
      players: 12,
      openingHour: 9,
      closingHour: 22,
      slotDuration: 60,
    },
  });
});

test("defaults optional venue details for older CSV files", () => {
  const result = parseGameRow({
    name: "Badminton",
    place: "Ahmedabad",
    price: "0",
    players: "2",
  });

  assert.equal(result.game.openingHour, 9);
  assert.equal(result.game.closingHour, 22);
  assert.equal(result.game.slotDuration, 60);
});

test("rejects missing fields, non-numeric prices, invalid capacities and hours", () => {
  const required = parseGameRow({ name: "Tennis", place: "Ahmedabad", players: "4" });
  assert.equal(required.error, "price is required");

  const badPrice = parseGameRow({
    name: "Tennis",
    place: "Ahmedabad",
    price: "free",
    players: "4",
  });
  assert.match(badPrice.error, /price/);

  const badPlayers = parseGameRow({
    name: "Tennis",
    place: "Ahmedabad",
    price: "400",
    players: "2.5",
  });
  assert.match(badPlayers.error, /players/);

  const badHours = parseGameRow({
    name: "Tennis",
    place: "Ahmedabad",
    price: "400",
    players: "4",
    openingHour: "21",
    closingHour: "9",
  });
  assert.match(badHours.error, /closingHour/);
});

test("deduplicates case-insensitive name and place pairs", () => {
  assert.equal(
    gameKey({ name: "Box Cricket", place: "Ahmedabad" }),
    gameKey({ name: " box cricket ", place: "ahmedabad" })
  );
  assert.notEqual(
    gameKey({ name: "Box Cricket", place: "Ahmedabad" }),
    gameKey({ name: "Box Cricket", place: "Surat" })
  );
});
