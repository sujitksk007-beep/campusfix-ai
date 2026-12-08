/** Retired email/OTP callback. Auth.js Credentials has no provider redirect callback. */
export async function GET(request: Request) {
  return Response.redirect(new URL("/login?error=Use+your+CampusFix+username+and+password", request.url), 307);
}
