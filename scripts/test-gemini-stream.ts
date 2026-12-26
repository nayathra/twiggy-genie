import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || "gemini-helium";

if (!apiKey) throw new Error("GEMINI_API_KEY is missing from .env");

const ai = new GoogleGenAI({ apiKey });

console.log("Starting Gemini stream...");

const stream = await ai.interactions.create({
  model,
  input: "Explain food ordering in three short sentences.",
  stream: true
});

for await (const event of stream) {
  if (event.event_type === "step.delta" && event.delta.type === "text") {
    process.stdout.write(event.delta.text);
  }

  if (event.event_type === "interaction.completed") {
    console.log("\n\nStream completed.");
  }
}
