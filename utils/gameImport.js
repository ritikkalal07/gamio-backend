const DEFAULTS = {
  openingHour: 9,
  closingHour: 22,
  slotDuration: 60,
};

function parseGameRow(row) {
  if (row.price == null || String(row.price).trim() === "") {
    return { error: "price is required" };
  }
  if (row.players == null || String(row.players).trim() === "") {
    return { error: "players is required" };
  }

  const game = {
    name: String(row.name ?? "").trim(),
    photo: String(row.photo ?? "").trim(),
    description: String(row.description ?? "").trim(),
    place: String(row.place ?? "").trim(),
    price: Number(row.price),
    players: Number(row.players),
    openingHour: row.openingHour == null || String(row.openingHour).trim() === ""
      ? DEFAULTS.openingHour
      : Number(row.openingHour),
    closingHour: row.closingHour == null || String(row.closingHour).trim() === ""
      ? DEFAULTS.closingHour
      : Number(row.closingHour),
    slotDuration: row.slotDuration == null || String(row.slotDuration).trim() === ""
      ? DEFAULTS.slotDuration
      : Number(row.slotDuration),
  };

  if (!game.name) return { error: "name is required" };
  if (!game.place) return { error: "place is required" };
  if (!Number.isFinite(game.price) || game.price < 0) {
    return { error: "price must be a non-negative number" };
  }
  if (!Number.isInteger(game.players) || game.players < 1) {
    return { error: "players must be a positive whole number" };
  }
  if (!Number.isInteger(game.openingHour) || game.openingHour < 0 || game.openingHour > 23) {
    return { error: "openingHour must be a whole hour from 0 to 23" };
  }
  if (!Number.isInteger(game.closingHour) || game.closingHour < 1 || game.closingHour > 24) {
    return { error: "closingHour must be a whole hour from 1 to 24" };
  }
  if (game.closingHour <= game.openingHour) {
    return { error: "closingHour must be later than openingHour" };
  }
  if (!Number.isInteger(game.slotDuration) || game.slotDuration < 15 || game.slotDuration > 1440) {
    return { error: "slotDuration must be a whole number of minutes from 15 to 1440" };
  }

  return { game };
}

function gameKey(game) {
  return `${game.name.trim().toLocaleLowerCase("en-US")}\u0000${game.place.trim().toLocaleLowerCase("en-US")}`;
}

module.exports = { DEFAULTS, gameKey, parseGameRow };
