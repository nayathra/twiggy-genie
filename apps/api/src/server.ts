import "dotenv/config";
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "twiggy-genie-api",
    message: "Twiggy Commerce API is running",
    timestamp: new Date().toISOString()
  });
});

const PORT = Number(process.env.PORT) || 4000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Twiggy API running at http://localhost:${PORT}`);
});
