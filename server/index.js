import path from "node:path";
import mongoose from "mongoose";
import { models } from "./models/index.js";
import { createApp } from "./app.js";
import dotenv from "dotenv";
dotenv.config();

const port = Number(process.env.PORT || 3000);
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/license_system",
);
const app = createApp(await models(mongoose.connection));
app.listen(port, process.env.HOST || '127.0.0.1', () =>
  console.log("License API listening on port " + port),
);

