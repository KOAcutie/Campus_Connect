import {initializeSchema} from "../src/db.ts";
import { createUser } from "../src/accounts.ts";
const [email, name = "Administrator", extension = "9001"] =
  process.argv.slice(2);
const password = process.env.CAMPUS_BOOTSTRAP_PASSWORD;
if (!email || !password)
  throw Error("Provide an email argument and CAMPUS_BOOTSTRAP_PASSWORD");
await initializeSchema();
console.log(
  await createUser({ name, email, password, extension, role: "admin" }, true),
);
