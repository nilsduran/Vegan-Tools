import { describe, expect, it } from "vitest";
import {
  normalizeUsername,
  validateUsername,
  isUsernameReserved,
  accountUsername,
} from "./user.js";

describe("User handle validation & reservation", () => {
  it("normalizes handles properly", () => {
    expect(normalizeUsername("@nils")).toBe("nils");
    expect(normalizeUsername("  Carla_Vegan  ")).toBe("Carla_Vegan");
  });

  it("reserves 'nils' and 'Nils' exclusively for nilsdula@gmail.com", () => {
    // Other users or undefined email must be rejected
    expect(isUsernameReserved("nils")).toBe(true);
    expect(isUsernameReserved("Nils")).toBe(true);
    expect(isUsernameReserved("NILS")).toBe(true);
    expect(isUsernameReserved("nils", "stranger@example.com")).toBe(true);
    expect(validateUsername("nils").valid).toBe(false);
    expect(validateUsername("Nils").valid).toBe(false);
    expect(validateUsername("nils", { email: "other@gmail.com" }).valid).toBe(false);
    expect(validateUsername("Nils", { email: "other@gmail.com" }).error).toBe("This username is reserved.");

    // Nils with his verified email is allowed
    expect(isUsernameReserved("nils", "nilsdula@gmail.com")).toBe(false);
    expect(isUsernameReserved("Nils", "nilsdula@gmail.com")).toBe(false);
    expect(isUsernameReserved("Nils", "NILSDULA@GMAIL.COM")).toBe(false);
    expect(validateUsername("nils", { email: "nilsdula@gmail.com" }).valid).toBe(true);
    expect(validateUsername("Nils", { email: "nilsdula@gmail.com" }).valid).toBe(true);
  });

  it("blocks system reserved names", () => {
    expect(validateUsername("admin").valid).toBe(false);
    expect(validateUsername("vegantools").valid).toBe(false);
    expect(validateUsername("vegan_tool").valid).toBe(false);
  });

  it("names an account by its handle, never by the full name Google gives", () => {
    const google = { id: "a1b2c3d4", email: "carla.puig@example.com", user_metadata: { full_name: "Carla Puig Serra", name: "Carla Puig Serra" } };
    expect(accountUsername(google)).toBe("carla.puig");
    expect(accountUsername({ ...google, user_metadata: { username: "@carla_bcn" } })).toBe("carla_bcn");
    expect(accountUsername({ id: "a1b2c3d4" })).toBe("vegi_a1b2c");
    expect(accountUsername({ id: "a1b2c3d4", user_metadata: { username: 7 } })).toBe("vegi_a1b2c");
  });

  it("does not let an account edit its own data to carry a reserved name", () => {
    for (const username of ["Nils", "admin", "Vegan.Tools", "the_vegan_tool"]) {
      expect(accountUsername({ id: "a1b2c3d4", email: "x@example.com", user_metadata: { username } }), username).toBe("vegi_a1b2c");
    }
    expect(accountUsername({ id: "a1b2c3d4", email: "nils@example.com" })).toBe("vegi_a1b2c");
    expect(accountUsername({ id: "a1b2c3d4", email: "nilsdula@gmail.com", user_metadata: { username: "nils" } })).toBe("nils");
  });

  it("keeps short handles from before the length rules", () => {
    expect(accountUsername({ id: "a1b2c3d4", email: "jo@example.com" })).toBe("jo");
  });

  it("accepts valid general usernames", () => {
    expect(validateUsername("carla_bcn").valid).toBe(true);
    expect(validateUsername("jordi.veg").valid).toBe(true);
  });
});
