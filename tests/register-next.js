// Auth.js uses extensionless Next imports resolved by Next's bundler.
// Resolve the same real modules when running Route Handler tests in Node.
import { register } from "node:module";
register("./next-loader.js", import.meta.url);
