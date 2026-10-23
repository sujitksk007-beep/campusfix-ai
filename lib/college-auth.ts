import { createHash } from "node:crypto";
import { HttpError } from "./http";
export function collegeIdentifier(value: unknown) {
 if(typeof value!=="string" || !/^[a-z0-9@._+\-]{1,254}$/i.test(value.trim())) throw new HttpError(400,"Enter your enrollment number or staff login ID.");
 return value.trim().toLowerCase();
}
export const credentialHash = (value: string) => createHash("sha256").update(value).digest("hex");
/** Internal username only, never presented as a verified contact email. */
export const collegeAlias = (identifier: string) => `${credentialHash(identifier)}@login.campusfix.invalid`;
