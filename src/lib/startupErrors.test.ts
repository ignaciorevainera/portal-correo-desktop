import { describe, expect, it } from "vitest";
import {
  getStartupErrorContent,
  getSupportCode,
  STARTUP_ERRORS,
} from "./startupErrors";
import type { GateStatusCode } from "../services/electronClient";

const CODES: GateStatusCode[] = [
  "AUTHORIZED",
  "VPN_LIMITED",
  "NO_LAN_DNS",
  "NO_LAN_ROUTE",
  "NO_LAN_TIMEOUT",
  "NO_PERMISSION",
  "NO_CONFIG",
  "BAD_CONFIG",
  "UNKNOWN",
];

describe("startupErrors", () => {
  it("define título, descripción y pasos para todos los códigos", () => {
    for (const code of CODES) {
      const content = getStartupErrorContent({ code });

      expect(content.title.length).toBeGreaterThan(0);
      if (code !== "AUTHORIZED" && code !== "VPN_LIMITED") {
        expect(content.description.length).toBeGreaterThan(0);
        expect(content.steps.length).toBeGreaterThanOrEqual(2);
      }

      const serialized = [
        content.title,
        content.description,
        ...content.steps,
      ].join(" ");

      expect(serialized).not.toMatch(/\\\\|config\.json|bootstrap|\bUNC\b/i);
    }
  });

  it("no repite títulos entre errores visibles", () => {
    const titles = CODES.filter(
      (code) => code !== "AUTHORIZED" && code !== "VPN_LIMITED",
    ).map((code) => getStartupErrorContent({ code }).title);

    expect(new Set(titles).size).toBe(titles.length);
  });

  it("cae en UNKNOWN para un código desconocido", () => {
    expect(
      getStartupErrorContent({ code: "OTRO" as GateStatusCode }),
    ).toBe(STARTUP_ERRORS.UNKNOWN);
  });

  it("no resuelve claves heredadas del prototipo", () => {
    for (const code of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(getStartupErrorContent({ code: code as GateStatusCode })).toBe(
        STARTUP_ERRORS.UNKNOWN,
      );
    }
  });

  it("trata AUTHORIZED y VPN_LIMITED como estados no renderizables en BlockedScreen", () => {
    expect(getStartupErrorContent({ code: "AUTHORIZED" })).toBe(
      STARTUP_ERRORS.UNKNOWN,
    );
    expect(getStartupErrorContent({ code: "VPN_LIMITED" })).toBe(
      STARTUP_ERRORS.UNKNOWN,
    );
  });

  it("sanea el código de soporte", () => {
    expect(getSupportCode("NO_CONFIG")).toBe("NO_CONFIG");
    expect(getSupportCode("constructor")).toBe("DESCONOCIDO");
    expect(getSupportCode("\\\\servidor\\config")).toBe("DESCONOCIDO");
    expect(getSupportCode("")).toBe("DESCONOCIDO");
  });
});
