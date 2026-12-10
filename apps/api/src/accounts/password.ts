import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const parameters = { memory: 19 * 1024, passes: 2, parallelism: 1, tagLength: 32 };
const hashPrefix = "$argon2id$v=19$m=19456,t=2,p=1";
const dummyHash = `${hashPrefix}$${Buffer.alloc(16).toString("base64").replace(/=+$/, "")}$${Buffer.alloc(32).toString("base64").replace(/=+$/, "")}`;

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const hash = await derive("argon2id", { ...parameters, message: password, nonce });
  return `${hashPrefix}$${nonce.toString("base64").replace(/=+$/, "")}$${hash.toString("base64").replace(/=+$/, "")}`;
}

export async function verifyPassword(password: string, passwordHash = dummyHash): Promise<boolean> {
  if (!passwordHash.startsWith(`${hashPrefix}$`)) return false;
  const [salt, hash] = passwordHash.slice(hashPrefix.length + 1).split("$");
  if (!salt || !hash) return false;

  const nonce = Buffer.from(salt, "base64");
  const expected = Buffer.from(hash, "base64");
  if (nonce.length !== 16 || expected.length !== parameters.tagLength) return false;

  const actual = await derive("argon2id", { ...parameters, message: password, nonce });
  return timingSafeEqual(actual, expected);
}
