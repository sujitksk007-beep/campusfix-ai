import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { hashPassword, normalizeUsername, validatePassword, query } from "@/lib/database";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 8192);
    if ("role" in body) throw new HttpError(400, "Account roles are assigned by CampusFix.");
    const username = normalizeUsername(body.username);
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    if (fullName.length < 1 || fullName.length > 120) throw new HttpError(400, "Enter your full name (up to 120 characters).");
    const password = validatePassword(body.password);
    if (password !== body.confirmPassword) throw new HttpError(400, "Passwords do not match.");
    const roll = typeof body.rollNumber === "string" ? body.rollNumber.trim().slice(0,40) : "";
    const department = typeof body.department === "string" ? body.department.trim().slice(0,100) : "";
    const semester = body.semester === "" || body.semester === undefined ? null : Number(body.semester);
    if (semester !== null && (!Number.isInteger(semester) || semester < 1 || semester > 12)) throw new HttpError(400, "Select a valid semester.");
    const hash = await hashPassword(password);
    await query("select app.register_student($1,$2,$3,$4,$5,$6)", [username, fullName, hash, roll, department, semester]);
    return Response.json({ success: true, message: "Account created. Sign in with your username and password." }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return Response.json({ error: "That username is already in use." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    return errorResponse(error);
  }
}
