const express = require('express');
const router = express.Router();

const multer = require("multer");
const csv = require("csv-parser");
const { Readable } = require("stream");
const xlsx = require("xlsx");
const Game = require("../models/Game");
const { getGames, createGame, updateGame, deleteGame ,getGameById} = require('../controllers/gameController');
const { protect, adminOnly } = require("../middleware/authMiddleware");
const { gameKey, parseGameRow } = require("../utils/gameImport");

router.get('/', getGames);
router.post('/', protect, adminOnly, createGame);
router.put('/:id', protect, adminOnly, updateGame);
router.delete('/:id', protect, adminOnly, deleteGame);
router.get('/:id', getGameById); // dd this new route

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function readCsv(buffer) {
  return new Promise((resolve, reject) => {
    const rows = [];
    Readable.from([buffer])
      .pipe(csv())
      .on("data", (row) => rows.push(row))
      .on("error", reject)
      .on("end", () => resolve(rows));
  });
}

// Bulk upload route
router.post(
  "/bulk-upload",
  protect,
  adminOnly,
  (req, res, next) => upload.single("file")(req, res, (error) => {
    if (error) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "File must be 10 MB or smaller."
        : "Could not read the uploaded file.";
      return res.status(400).json({ success: false, message });
    }
    return next();
  }),
  async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }

    const fileExt = req.file.originalname.split(".").pop().toLowerCase();
    let rows;
    if (fileExt === "csv") {
      rows = await readCsv(req.file.buffer);
    } else if (["xlsx", "xls"].includes(fileExt)) {
      const workbook = xlsx.read(req.file.buffer, { type: "buffer" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = xlsx.utils.sheet_to_json(sheet);
    } else {
      return res.status(400).json({ success: false, message: "Invalid file format. Please upload .csv or .xlsx" });
    }
    if (!rows.length) {
      return res.status(400).json({ success: false, message: "The file is empty or invalid" });
    }

    const validGames = [];
    const errors = [];
    rows.forEach((row, index) => {
      const result = parseGameRow(row);
      if (result.error) {
        errors.push(`Row ${index + 2}: ${result.error}`);
      } else {
        validGames.push(result.game);
      }
    });

    if (errors.length) {
      return res.status(400).json({
        success: false,
        message: "Validation failed for some rows.",
        errors,
      });
    }

    const fileKeys = new Set();
    const deduplicatedGames = validGames.filter((game) => {
      const key = gameKey(game);
      if (fileKeys.has(key)) return false;
      fileKeys.add(key);
      return true;
    });
    const names = [...new Set(deduplicatedGames.map((game) => game.name))];
    const namePatterns = names.map((name) => new RegExp(
      `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      "i"
    ));
    const existing = await Game.find({ name: { $in: namePatterns } }).select("name place").lean();
    const existingKeys = new Set(existing.map(gameKey));
    const uniqueGames = deduplicatedGames.filter((game) => !existingKeys.has(gameKey(game)));
    const skipped = validGames.length - uniqueGames.length;

    if (uniqueGames.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No new games were imported; all rows already exist.",
        imported: 0,
        skipped,
      });
    }

    await Game.insertMany(uniqueGames);

    return res.status(200).json({
      success: true,
      message: `${uniqueGames.length} games uploaded successfully.`,
      imported: uniqueGames.length,
      skipped,
    });
  } catch (err) {
    console.error("Bulk upload error:", err);
    return res.status(500).json({ success: false, message: "Error processing file" });
  }
  }
);

module.exports = router;
