import mongoose from "mongoose";

export async function connectDatabase(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  const databaseName = process.env.MONGODB_DATABASE?.trim();

  if (!uri) {
    throw new Error("MONGODB_URI is missing from environment variables");
  }

  if (!databaseName) {
    throw new Error("MONGODB_DATABASE is missing from environment variables");
  }

  await mongoose.connect(uri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 10000
  });

  console.log(
    `MongoDB connected successfully: ${mongoose.connection.name}`
  );
}
